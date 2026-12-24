import { useCallback, useEffect, useRef, useState } from 'react';
import { FormatToolbar } from '../templateEditor/FormatToolbar';
import { Sheet } from '../templateEditor/Sheet';
import {
  PAGE_H,
  PAGE_W,
  cloneElement,
} from '../templateEditor/editorModel';
import { extractEditableElementsFromPdf } from '../../lib/pdfPages';
import {
  buildMultiPageTextLayout,
  extractEditableElementsFromDocx,
} from '../../lib/docxLayout';
import { captureRichSelection, clearCapturedSelection } from '../../lib/richText';
import type { Template } from '../../types/template';
import type {
  EditorElement,
  TemplateEditorLayout,
} from '../../types/template-editor';
import '../../styles/template-editor.css';

const MAX_HISTORY = 40;

interface EnvelopeInlineEditorProps {
  template: Template;
  initialLayout: TemplateEditorLayout | null;
  mergedBody: string;
  onChange: (layout: TemplateEditorLayout) => void;
  onDone: () => void;
  onCancel: () => void;
}

export function EnvelopeInlineEditor({
  template,
  initialLayout,
  mergedBody,
  onChange,
  onDone,
  onCancel,
}: EnvelopeInlineEditorProps) {
  const [elements, setElements] = useState<EditorElement[]>([]);
  const [pageHeight, setPageHeight] = useState(PAGE_H);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('Loading editable document…');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0.78);
  const [past, setPast] = useState<EditorElement[][]>([]);
  const [future, setFuture] = useState<EditorElement[][]>([]);

  const elementsRef = useRef<EditorElement[]>([]);
  const pageHeightRef = useRef(PAGE_H);
  const lastPushRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });

  useEffect(() => {
    elementsRef.current = elements;
  }, [elements]);

  useEffect(() => {
    pageHeightRef.current = pageHeight;
  }, [pageHeight]);

  // Keep selected words captured for the Word-style FormatToolbar dropdowns/color pickers.
  useEffect(() => {
    if (!selectedId) {
      clearCapturedSelection();
      return;
    }
    const onSel = () => captureRichSelection(selectedId);
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, [selectedId]);

  const emitLayout = useCallback(
    (els: EditorElement[], h: number) => {
      onChange({
        version: 1,
        pageWidth: PAGE_W,
        pageHeight: h,
        elements: els,
      });
    },
    [onChange],
  );

  // Load initial editable layout (existing edit -> saved template layout -> PDF/DOCX/text).
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPast([]);
    setFuture([]);
    setSelectedId(null);
    setEditingId(null);

    const apply = (els: EditorElement[], h: number) => {
      if (cancelled) return;
      const cloned = els.map(cloneElement);
      setElements(cloned);
      setPageHeight(h);
      elementsRef.current = cloned;
      pageHeightRef.current = h;
      emitLayout(cloned, h);
      setLoading(false);
    };

    if (initialLayout && initialLayout.elements.length > 0) {
      apply(initialLayout.elements, initialLayout.pageHeight || PAGE_H);
      return () => {
        cancelled = true;
      };
    }

    if (template.layout && template.layout.elements.length > 0) {
      apply(template.layout.elements, template.layout.pageHeight || PAGE_H);
      return () => {
        cancelled = true;
      };
    }

    const ext = template.originalMimeType?.toLowerCase() ?? '';
    if (ext === 'pdf' && template.originalFilePath) {
      extractEditableElementsFromPdf(template.originalFilePath, PAGE_W, PAGE_H, (msg) => {
        if (!cancelled) setStatus(msg);
      })
        .then((res) => apply(res.elements, res.pageHeight))
        .catch(() => {
          const fb = buildMultiPageTextLayout(mergedBody, PAGE_W, PAGE_H);
          apply(fb.elements, fb.pageHeight);
        });
      return () => {
        cancelled = true;
      };
    }

    if (ext === 'docx' && template.originalFilePath) {
      extractEditableElementsFromDocx(template.originalFilePath, PAGE_W, PAGE_H, (msg) => {
        if (!cancelled) setStatus(msg);
      })
        .then((res) => {
          if (res.elements.length > 0) apply(res.elements, res.pageHeight);
          else {
            const fb = buildMultiPageTextLayout(mergedBody, PAGE_W, PAGE_H);
            apply(fb.elements, fb.pageHeight);
          }
        })
        .catch(() => {
          const fb = buildMultiPageTextLayout(mergedBody, PAGE_W, PAGE_H);
          apply(fb.elements, fb.pageHeight);
        });
      return () => {
        cancelled = true;
      };
    }

    const fb = buildMultiPageTextLayout(mergedBody, PAGE_W, PAGE_H);
    apply(fb.elements, fb.pageHeight);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template.id]);

  const commit = useCallback(
    (
      updater: (prev: EditorElement[]) => EditorElement[],
      coalesceKey?: string,
    ) => {
      const prev = elementsRef.current;
      const next = updater(prev);
      const nowMs = Date.now();
      const coalesce =
        Boolean(coalesceKey) &&
        lastPushRef.current.key === coalesceKey &&
        nowMs - lastPushRef.current.at < 450;

      if (!coalesce) {
        setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), prev.map(cloneElement)]);
        setFuture([]);
      }
      lastPushRef.current = { key: coalesceKey ?? '', at: nowMs };
      elementsRef.current = next;
      setElements(next);
      emitLayout(next, pageHeightRef.current);
    },
    [emitLayout],
  );

  const undo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const target = prevPast[prevPast.length - 1];
      setFuture((f) => [elementsRef.current.map(cloneElement), ...f.slice(0, MAX_HISTORY - 1)]);
      elementsRef.current = target;
      setElements(target);
      setSelectedId(null);
      setEditingId(null);
      emitLayout(target, pageHeightRef.current);
      return prevPast.slice(0, -1);
    });
  }, [emitLayout]);

  const redo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const target = prevFuture[0];
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), elementsRef.current.map(cloneElement)]);
      elementsRef.current = target;
      setElements(target);
      setSelectedId(null);
      setEditingId(null);
      emitLayout(target, pageHeightRef.current);
      return prevFuture.slice(1);
    });
  }, [emitLayout]);

  const updateElement = (id: string, patch: Partial<EditorElement>, key?: string) => {
    commit(
      (prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      key ?? `prop:${id}:${Object.keys(patch).sort().join(',')}`,
    );
  };

  const selected = elements.find((e) => e.id === selectedId) ?? null;

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 10,
          flexWrap: 'wrap',
        }}
      >
        <div className="muted" style={{ fontSize: 12.5 }}>
          Double-click any line to edit text, fill blanks, or select words to format (bold, underline, font, color).
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn ghost sm" onClick={onCancel}>
            Cancel edits
          </button>
          <button type="button" className="btn primary sm" onClick={onDone}>
            Done editing ✓
          </button>
        </div>
      </div>

      <FormatToolbar
        selected={selected}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        zoom={zoom}
        onUndo={undo}
        onRedo={redo}
        onZoomOut={() => setZoom((z) => Math.max(0.45, +(z - 0.1).toFixed(2)))}
        onZoomIn={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))}
        onUpdate={(id, patch) => updateElement(id, patch)}
      />

      <div
        className="te-scroll"
        style={{ maxHeight: 460, minHeight: 320, padding: 18 }}
      >
        {loading ? (
          <div className="empty" style={{ padding: 48 }}>
            {status}
          </div>
        ) : (
          <div
            style={{
              width: PAGE_W * zoom,
              height: pageHeight * zoom,
              margin: '0 auto',
              position: 'relative',
            }}
          >
            <Sheet
              elements={elements}
              pageHeight={pageHeight}
              selectedId={selectedId}
              editingId={editingId}
              zoom={zoom}
              preview={false}
              onSelect={setSelectedId}
              onMove={(id, x, y) => updateElement(id, { x, y }, `move:${id}`)}
              onResize={(id, p) => updateElement(id, p, `resize:${id}`)}
              onEditStart={(id) => {
                setSelectedId(id);
                setEditingId(id);
              }}
              onEditChange={(id, text, richHtml) =>
                updateElement(id, { text, richHtml }, `edit:${id}`)
              }
              onEditEnd={() => setEditingId(null)}
              onCellChange={(id, r, c, value) =>
                commit(
                  (prev) =>
                    prev.map((e) => {
                      if (e.id !== id || !e.cells) return e;
                      const cells = e.cells.map((row) => [...row]);
                      if (!cells[r]) cells[r] = [];
                      cells[r][c] = value;
                      return { ...e, cells };
                    }),
                  `cell:${id}:${r}:${c}`,
                )
              }
              onImageUpload={() => {}}
              onDropAdd={() => {}}
            />
          </div>
        )}
      </div>
    </div>
  );
}
