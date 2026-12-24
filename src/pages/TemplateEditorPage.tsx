import { useCallback, useEffect, useRef, useState } from 'react';
import { LeftPanel, type PaletteAddKind } from '../components/templateEditor/LeftPanel';
import { Sheet } from '../components/templateEditor/Sheet';
import { PropertiesPanel } from '../components/templateEditor/PropertiesPanel';
import { FormatToolbar } from '../components/templateEditor/FormatToolbar';
import {
  PAGE_H,
  PAGE_W,
  bodyFromElements,
  cloneElement,
  createElement,
  createTableElement,
} from '../components/templateEditor/editorModel';
import { compressImage, toErrorMessage, uid } from '../lib/utils';
import { pushToast } from '../lib/toast';
import {
  downloadTemplateSource,
  listTemplates,
  saveTemplate,
} from '../services/templates';
import { extractEditableElementsFromPdf } from '../lib/pdfPages';
import {
  extractEditableElementsFromDocx,
  buildMultiPageTextLayout,
} from '../lib/docxLayout';
import type { Template, TemplateKind } from '../types/template';
import type { EditorElement, TemplateEditorLayout } from '../types/template-editor';
import '../styles/template-editor.css';

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 1.6;
const MAX_HISTORY = 60;

function snapshotElements(list: EditorElement[]): EditorElement[] {
  return list.map(cloneElement);
}

function readImageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = rej;
    img.src = src;
  });
}

/** Next free spot for click-to-add elements (simple cascade). */
function nextSpot(elements: EditorElement[], pageHeight: number): { x: number; y: number } {
  const y = elements.reduce((m, el) => Math.max(m, el.y + el.height), 0) + 32;
  return { x: 56, y: Math.min(Math.max(y, 60), pageHeight - 120) };
}

function isPdfPageBackground(el: EditorElement): boolean {
  return (
    el.type === 'image' &&
    (el.pageBackground ||
      (el.x === 0 &&
        el.y === 0 &&
        el.width >= PAGE_W - 2 &&
        el.height >= 100))
  );
}

function OriginalPdfPreview({
  path,
  fileName,
}: {
  path: string;
  fileName: string | null;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let objectUrl: string | null = null;
    setUrl(null);
    setError(null);

    downloadTemplateSource(path)
      .then((file) => {
        if (disposed) return;
        objectUrl = URL.createObjectURL(file);
        setUrl(objectUrl);
      })
      .catch((err) => {
        if (!disposed) setError(toErrorMessage(err));
      });

    return () => {
      disposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <h3>Original template</h3>
        <span className="muted">{fileName ?? 'Uploaded PDF'}</span>
      </div>
      <p className="muted" style={{ marginBottom: 12 }}>
        This is the uploaded PDF exactly as provided. Switch to Edit content to change its extracted text.
      </p>
      {error ? (
        <p role="alert" style={{ color: 'var(--danger)' }}>
          {error}
        </p>
      ) : url ? (
        <iframe
          title={`Original template: ${fileName ?? 'PDF'}`}
          src={url}
          style={{ width: '100%', height: '78vh', minHeight: 600, border: '1px solid var(--line)' }}
        />
      ) : (
        <p className="muted">Loading original PDF…</p>
      )}
    </div>
  );
}

export function TemplateEditorPage({
  onBack,
  initialTemplateId,
}: {
  onBack: () => void;
  initialTemplateId?: string | null;
}) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<TemplateKind>('employee');
  const [elements, setElements] = useState<EditorElement[]>([]);
  const [documentHeight, setDocumentHeight] = useState(PAGE_H);
  const [layoutId, setLayoutId] = useState<string | null>(null);
  const [letterhead, setLetterhead] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [originalMeta, setOriginalMeta] = useState<{
    originalFilePath?: string | null;
    originalFilename?: string | null;
    originalMimeType?: string | null;
  }>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0.72);
  const [preview, setPreview] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importingPdf, setImportingPdf] = useState(false);
  const [importStatus, setImportStatus] = useState('Loading template layout…');
  const [past, setPast] = useState<EditorElement[][]>([]);
  const [future, setFuture] = useState<EditorElement[][]>([]);
  const elementsRef = useRef<EditorElement[]>([]);
  const loadSeqRef = useRef(0);
  const lastPushRef = useRef<{ kind: string; at: number }>({ kind: '', at: 0 });
  const imageInputRef = useRef<HTMLInputElement>(null);
  const pendingImageId = useRef<string | null>(null);

  useEffect(() => {
    elementsRef.current = elements;
  }, [elements]);

  const clearHistory = useCallback(() => {
    setPast([]);
    setFuture([]);
    lastPushRef.current = { kind: '', at: 0 };
  }, []);

  const commitElements = useCallback(
    (
      updater: EditorElement[] | ((prev: EditorElement[]) => EditorElement[]),
      coalesceKey?: string,
    ) => {
      const prev = elementsRef.current;
      const next = typeof updater === 'function' ? updater(prev) : updater;
      const nowMs = Date.now();
      const shouldCoalesce =
        Boolean(coalesceKey) &&
        lastPushRef.current.kind === coalesceKey &&
        nowMs - lastPushRef.current.at < 450;

      if (!shouldCoalesce) {
        setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), snapshotElements(prev)]);
        setFuture([]);
      }
      lastPushRef.current = { kind: coalesceKey ?? '', at: nowMs };
      elementsRef.current = next;
      setElements(next);
      setDirty(true);
    },
    [],
  );

  const undo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const target = prevPast[prevPast.length - 1];
      const currentSnap = snapshotElements(elementsRef.current);
      setFuture((prevFuture) => [currentSnap, ...prevFuture.slice(0, MAX_HISTORY - 1)]);
      elementsRef.current = target;
      setElements(target);
      setSelectedId(null);
      setEditingId(null);
      setDirty(true);
      lastPushRef.current = { kind: '', at: 0 };
      return prevPast.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const target = prevFuture[0];
      const currentSnap = snapshotElements(elementsRef.current);
      setPast((prevPast) => [...prevPast.slice(-(MAX_HISTORY - 1)), currentSnap]);
      elementsRef.current = target;
      setElements(target);
      setSelectedId(null);
      setEditingId(null);
      setDirty(true);
      lastPushRef.current = { kind: '', at: 0 };
      return prevFuture.slice(1);
    });
  }, []);

  useEffect(() => {
    let disposed = false;
    listTemplates()
      .then((data) => {
        if (disposed) return;
        setTemplates(data);
        if (initialTemplateId) {
          const t = data.find((x) => x.id === initialTemplateId);
          if (t) {
            applyTemplate(t);
          }
        }
      })
      .catch((e) => console.error('Failed to load templates for editor', e));
    return () => {
      disposed = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markDirty = useCallback(() => setDirty(true), []);

  const resetToBlank = () => {
    setName('');
    setKind('employee');
    setElements([]);
    setDocumentHeight(PAGE_H);
    clearHistory();
    setLayoutId(null);
    setLetterhead(null);
    setShowOriginal(false);
    setOriginalMeta({});
    setSelectedId(null);
    setEditingId(null);
    setDirty(false);
    setPreview(false);
  };

  const applyTemplate = (t: Template) => {
    setName(t.name);
    setKind(t.kind);
    setLayoutId(t.id);
    setDocumentHeight(t.layout?.pageHeight ?? PAGE_H);
    setLetterhead(t.letterhead);
    setOriginalMeta({
      originalFilePath: t.originalFilePath,
      originalFilename: t.originalFilename,
      originalMimeType: t.originalMimeType,
    });
    setShowOriginal(false);
    setSelectedId(null);
    setEditingId(null);
    setDirty(false);
    setPreview(false);
    clearHistory();

    const seq = ++loadSeqRef.current;
    const savedLayout = t.layout;
    const hasLayout =
      savedLayout && Array.isArray(savedLayout.elements) && savedLayout.elements.length > 0;
    const ext = t.originalMimeType?.toLowerCase() ?? '';
    const pdfPath = ext === 'pdf' ? t.originalFilePath : null;
    const docxPath = ext === 'docx' ? t.originalFilePath : null;
    const savedPageBackgroundCount = savedLayout?.elements.filter(isPdfPageBackground).length ?? 0;
    const hasLegacyPdfBackground = savedLayout?.elements.some(
      (el) => isPdfPageBackground(el) && !el.pageBackground,
    );
    const expectedPageCount = Math.max(
      1,
      Math.round(((savedLayout?.pageHeight ?? PAGE_H) + 24) / (PAGE_H + 24)),
    );
    const hasOverflowingPageOneText = savedLayout?.elements.some(
      (el) =>
        el.y < PAGE_H &&
        ((el.y + el.height > PAGE_H &&
          (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph')) ||
          (el.type === 'paragraph' &&
            (el.height > 200 || (el.text?.length ?? 0) > 500))),
    );
    const needsPdfLayoutRefresh =
      !!pdfPath &&
      (!hasLayout ||
        savedPageBackgroundCount < expectedPageCount ||
        hasLegacyPdfBackground ||
        hasOverflowingPageOneText);

    if (savedLayout && hasLayout && !needsPdfLayoutRefresh) {
      setElements(savedLayout.elements.map(cloneElement));
      setImportingPdf(false);
    } else if (pdfPath) {
      setElements([]);
      setImportingPdf(true);
      setImportStatus('Loading PDF layout & editable text…');
      extractEditableElementsFromPdf(pdfPath, PAGE_W, PAGE_H, (msg) => {
        if (loadSeqRef.current === seq) setImportStatus(msg);
      })
        .then((layout) => {
          if (loadSeqRef.current !== seq) return;
          const extractedPageOne = layout.elements.filter((el) => el.y < PAGE_H);
          const oldForeground = savedLayout
            ? savedLayout.elements.filter((el) => !isPdfPageBackground(el))
            : [];
          const keepExistingPageOneElement = (el: EditorElement) => {
            if (el.y >= PAGE_H || el.y + el.height > PAGE_H) return false;
            if (el.type === 'paragraph') {
              return el.height <= 200 && (el.text?.length ?? 0) <= 500;
            }
            if (el.type === 'text' || el.type === 'heading') {
              return el.height <= 100 && (el.text?.length ?? 0) <= 300;
            }
            return true;
          };
          const hasExistingPageText = oldForeground.some(
            (el) =>
              keepExistingPageOneElement(el) &&
              (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph'),
          );
          const pageOneForeground = hasExistingPageText
            ? oldForeground.filter(keepExistingPageOneElement)
            : [
                ...oldForeground.filter(keepExistingPageOneElement),
                ...extractedPageOne.filter((el) => !el.pageBackground),
              ];
          const laterPages = layout.elements.filter((el) => el.y >= PAGE_H);
          const pageOneBackground = extractedPageOne.filter((el) => el.pageBackground);

          setElements([...pageOneBackground, ...pageOneForeground, ...laterPages]);
          setDocumentHeight(layout.pageHeight);
        })
        .catch((err) => {
          if (loadSeqRef.current !== seq) return;
          console.error('Failed to build editable PDF layout:', err);
          if (t.body.trim()) {
            const fallback = buildMultiPageTextLayout(t.body, PAGE_W, PAGE_H);
            setElements(fallback.elements);
            setDocumentHeight(fallback.pageHeight);
          }
          pushToast('Loaded plain text — could not extract PDF layout');
        })
        .finally(() => {
          if (loadSeqRef.current === seq) setImportingPdf(false);
        });
    } else if (docxPath) {
      setElements([]);
      setImportingPdf(true);
      setImportStatus('Loading Word document layout…');
      extractEditableElementsFromDocx(docxPath, PAGE_W, PAGE_H, (msg) => {
        if (loadSeqRef.current === seq) setImportStatus(msg);
      })
        .then((layout) => {
          if (loadSeqRef.current !== seq) return;
          if (layout.elements.length > 0) {
            setElements(layout.elements);
            setDocumentHeight(layout.pageHeight);
          } else if (t.body.trim()) {
            const fallback = buildMultiPageTextLayout(t.body, PAGE_W, PAGE_H);
            setElements(fallback.elements);
            setDocumentHeight(fallback.pageHeight);
          }
        })
        .catch((err) => {
          if (loadSeqRef.current !== seq) return;
          console.error('Failed to build editable DOCX layout:', err);
          if (t.body.trim()) {
            const fallback = buildMultiPageTextLayout(t.body, PAGE_W, PAGE_H);
            setElements(fallback.elements);
            setDocumentHeight(fallback.pageHeight);
          }
          pushToast('Loaded plain text — could not convert .docx layout');
        })
        .finally(() => {
          if (loadSeqRef.current === seq) setImportingPdf(false);
        });
    } else if (t.body.trim()) {
      const textLayout = buildMultiPageTextLayout(t.body, PAGE_W, PAGE_H);
      setElements(textLayout.elements);
      setDocumentHeight(textLayout.pageHeight);
      setImportingPdf(false);
    } else {
      setElements([]);
      setImportingPdf(false);
    }
  };

  const loadTemplate = (id: string) => {
    if (!id) {
      resetToBlank();
      return;
    }
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    if (confirm(`Open "${t.name}" in the editor? Unsaved changes will be lost.`)) {
      applyTemplate(t);
    }
  };

  const addElementAt = (
    kind: PaletteAddKind,
    mergeField: string | undefined,
    x: number,
    y: number,
  ) => {
    const el = createElement(kind === 'merge' ? 'merge' : kind, x, y, mergeField);
    commitElements((prev) => [...prev, el]);
    setSelectedId(el.id);
    setEditingId(null);
  };

  const addFromPanel = (kind: PaletteAddKind, mergeField?: string) => {
    if (kind === 'image') {
      pendingImageId.current = null;
      imageInputRef.current?.click();
      return;
    }
    const spot = nextSpot(elements, documentHeight);
    addElementAt(kind, mergeField, spot.x, spot.y);
  };

  const addTable = (rows: number, cols: number) => {
    const spot = nextSpot(elements, documentHeight);
    const el = createTableElement(
      {
        id: uid('el'),
        type: 'table',
        x: spot.x,
        y: spot.y,
        width: 520,
        height: 60,
      },
      rows,
      cols,
    );
    commitElements((prev) => [...prev, el]);
    setSelectedId(el.id);
    setEditingId(null);
  };

  const dropAdd = (
    kind: PaletteAddKind,
    mergeField: string | undefined,
    x: number,
    y: number,
  ) => {
    addElementAt(kind, mergeField, x, y);
    if (kind === 'image') {
      pushToast('Image added — click “Upload image” on the element to choose a file');
    }
  };

  const onImageFile = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    if (!f) return;
    try {
      const src = await compressImage(f, 1400, 0.82);
      const targetId = pendingImageId.current;
      if (targetId) {
        const existing = elements.find((e) => e.id === targetId);
        if (existing) {
          commitElements((prev) =>
            prev.map((e) =>
              e.id === targetId ? { ...e, src } : e,
            ),
          );
          setSelectedId(targetId);
        }
        return;
      }
      const spot = nextSpot(elements, documentHeight);
      const dims = await readImageSize(src);
      const w = Math.min(420, Math.max(80, dims.w));
      const h = Math.round((w * dims.h) / dims.w);
      const el = createElement('image', spot.x, spot.y);
      el.src = src;
      el.width = w;
      el.height = h;
      commitElements((prev) => [...prev, el]);
      setSelectedId(el.id);
      pushToast('Image added');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not read image');
    } finally {
      ev.target.value = '';
      pendingImageId.current = null;
    }
  };

  const updateElement = (id: string, patch: Partial<EditorElement>, coalesceKey?: string) => {
    commitElements(
      (prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      coalesceKey ?? `prop:${id}:${Object.keys(patch).sort().join(',')}`,
    );
  };

  const onCellChange = (id: string, r: number, c: number, value: string) => {
    commitElements(
      (prev) =>
        prev.map((e) => {
          if (e.id !== id || !e.cells) return e;
          const cells = e.cells.map((row) => [...row]);
          if (!cells[r]) cells[r] = [];
          cells[r][c] = value;
          return { ...e, cells };
        }),
      `cell:${id}:${r}:${c}`,
    );
  };

  const deleteElement = (id: string) => {
    commitElements((prev) => prev.filter((e) => e.id !== id));
    if (selectedId === id) setSelectedId(null);
    if (editingId === id) setEditingId(null);
  };

  const startEditing = (id: string) => {
    setSelectedId(id);
    setEditingId(id);
  };

  const doSave = async () => {
    if (!name.trim()) {
      pushToast('Template name is required');
      return;
    }
    setSaving(true);
    const layout: TemplateEditorLayout = {
      version: 1,
      pageWidth: PAGE_W,
      pageHeight: documentHeight,
      elements,
    };
    const body = bodyFromElements(elements);
    const base = {
      name: name.trim(),
      kind,
      body,
      letterhead,
      ...originalMeta,
    };
    const viewingOriginalPdf =
      showOriginal && originalMeta.originalMimeType?.toLowerCase() === 'pdf';
    try {
      const saved = await saveTemplate(
        layoutId,
        viewingOriginalPdf ? base : { ...base, layout },
      );
      setLayoutId(saved.id);
      setDirty(false);
      pushToast('Template saved');
      const updated = await listTemplates().catch(() => null);
      if (updated) setTemplates(updated);
    } catch (err) {
      const msg = toErrorMessage(err);
      if (viewingOriginalPdf) {
        pushToast('Could not save template: ' + msg);
        return;
      }
      try {
        await saveTemplate(layoutId, base);
        setDirty(false);
        pushToast(
          'Template text saved, but the visual layout could not be stored. Run the 0015 migration in Supabase to enable it. Details: ' +
            msg,
        );
      } catch (err2) {
        pushToast('Could not save template: ' + toErrorMessage(err2));
      }
    } finally {
      setSaving(false);
    }
  };

  const goBack = () => {
    if (dirty && !confirm('You have unsaved changes. Leave without saving?')) return;
    onBack();
  };

  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreview(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview]);

  useEffect(() => {
    if (preview) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const tag = t?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        t?.isContentEditable
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (e.key === 'Escape') {
        if (editingId) {
          setEditingId(null);
          e.preventDefault();
        } else {
          setSelectedId(null);
        }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId) {
          e.preventDefault();
          deleteElement(selectedId);
        }
        return;
      }
      if (e.key.startsWith('Arrow') && selectedId) {
        e.preventDefault();
        const dx =
          e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        const dy =
          e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        const step = e.shiftKey ? 10 : 1;
        const el = elements.find((x) => x.id === selectedId);
        if (el) {
          commitElements(
            (prev) =>
              prev.map((x) =>
                x.id === selectedId
                  ? {
                      ...x,
                      x: Math.max(0, Math.min(PAGE_W - x.width, x.x + dx * step)),
                      y: Math.max(0, Math.min(documentHeight - x.height, x.y + dy * step)),
                    }
                  : x,
              ),
            `nudge:${selectedId}`,
          );
        }
        return;
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const el = elements.find((x) => x.id === selectedId);
        if (
          el &&
          (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph')
        ) {
          setEditingId(el.id);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, selectedId, editingId, elements]);

  const selected = elements.find((e) => e.id === selectedId) ?? null;
  const isOriginalPdf =
    originalMeta.originalMimeType?.toLowerCase() === 'pdf' &&
    !!originalMeta.originalFilePath;

  return (
    <div>
      <div className="section-title">
        <h2>Template Editor</h2>
      </div>

      <div
        className="card te-topbar"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, marginBottom: 16, padding: '12px 16px', flexWrap: 'wrap' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button className="btn ghost sm" onClick={goBack}>
            ← Back
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="muted">Template name:</span>
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                markDirty();
              }}
              placeholder="Untitled Template"
              style={{ width: 200 }}
              aria-label="Template name"
            />
          </div>
          <select
            style={{ width: 120 }}
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as TemplateKind);
              markDirty();
            }}
            aria-label="Template type"
          >
            <option value="employee">Employee</option>
            <option value="vendor">Vendor</option>
          </select>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            style={{ width: 170 }}
            value={layoutId ?? ''}
            onChange={(e) => loadTemplate(e.target.value)}
            aria-label="Load existing template"
            title="Load an existing template into the editor"
          >
            <option value="">Load existing…</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {isOriginalPdf && (
            <>
              <button
                className={showOriginal ? 'btn primary' : 'btn ghost'}
                onClick={() => {
                  setPreview(false);
                  setShowOriginal(true);
                }}
              >
                Original PDF
              </button>
              <button
                className={!showOriginal ? 'btn primary' : 'btn ghost'}
                onClick={() => {
                  setPreview(false);
                  setShowOriginal(false);
                }}
              >
                Edit content
              </button>
            </>
          )}
          {!isOriginalPdf && (
            <button className="btn ghost" onClick={() => setPreview(true)}>
              Preview
            </button>
          )}
          <button className="btn primary" onClick={doSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      {preview ? (
        <div className="te-preview">
          <div className="te-preview-bar">
            <button className="btn ghost sm" onClick={() => setPreview(false)}>
              ← Back to editor
            </button>
            <strong style={{ marginLeft: 10 }}>{name.trim() || 'Untitled Template'}</strong>
          </div>
          <div className="te-scroll">
            <div
              style={{
                width: PAGE_W * zoom,
                height: documentHeight * zoom,
                margin: '0 auto',
                position: 'relative',
              }}
            >
              <Sheet
                elements={elements}
                pageHeight={documentHeight}
                selectedId={null}
                editingId={null}
                zoom={zoom}
                preview
                onSelect={() => {}}
                onMove={() => {}}
                onResize={() => {}}
                onEditStart={() => {}}
                onEditChange={() => {}}
                onEditEnd={() => {}}
                onCellChange={() => {}}
                onImageUpload={() => {}}
                onDropAdd={() => {}}
              />
            </div>
          </div>
        </div>
      ) : showOriginal && isOriginalPdf ? (
        <OriginalPdfPreview
          path={originalMeta.originalFilePath!}
          fileName={originalMeta.originalFilename ?? null}
        />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '220px minmax(0, 1fr) 250px', gap: 16, alignItems: 'start' }}>
          <LeftPanel onAdd={addFromPanel} onAddTable={addTable} />

          <div className="card te-stage">
            <FormatToolbar
              selected={selected}
              canUndo={past.length > 0}
              canRedo={future.length > 0}
              zoom={zoom}
              onUndo={undo}
              onRedo={redo}
              onZoomOut={() => setZoom((z) => Math.max(MIN_ZOOM, +(z - 0.1).toFixed(2)))}
              onZoomIn={() => setZoom((z) => Math.min(MAX_ZOOM, +(z + 0.1).toFixed(2)))}
              onUpdate={updateElement}
            />
            {importingPdf && (
              <div className="muted" style={{ padding: '4px 10px 8px' }}>
                {importStatus}
              </div>
            )}
            <div className="te-scroll">
              <div
                style={{
                  width: PAGE_W * zoom,
                  height: documentHeight * zoom,
                  margin: '0 auto',
                  position: 'relative',
                }}
              >
                <Sheet
                  elements={elements}
                  pageHeight={documentHeight}
                  selectedId={selectedId}
                  editingId={editingId}
                  zoom={zoom}
                  preview={false}
                  onSelect={setSelectedId}
                  onMove={(id, x, y) => updateElement(id, { x, y })}
                  onResize={(id, p) => updateElement(id, p)}
                  onEditStart={startEditing}
                  onEditChange={(id, text, richHtml) =>
                    updateElement(id, { text, richHtml }, `edit:${id}`)
                  }
                  onEditEnd={() => setEditingId(null)}
                  onCellChange={onCellChange}
                  onImageUpload={(id) => {
                    pendingImageId.current = id;
                    imageInputRef.current?.click();
                  }}
                  onDropAdd={dropAdd}
                />
              </div>
            </div>
          </div>

          <PropertiesPanel
            element={selected}
            onUpdate={updateElement}
            onDelete={deleteElement}
            onImageUpload={(id) => {
              pendingImageId.current = id;
              imageInputRef.current?.click();
            }}
          />
        </div>
      )}

      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={onImageFile}
      />
    </div>
  );
}