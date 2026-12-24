import { useEffect, useRef } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { EditorElement } from '../../types/template-editor';
import { getElementHtml, htmlToPlainText, sanitizeRichHtml } from '../../lib/richText';
import { PAGE_H, PAGE_W, defaultSignLabel } from './editorModel';
import type { PaletteAddKind } from './LeftPanel';

type HandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const HANDLE_VEC: Record<HandleDir, [-1 | 0 | 1, -1 | 0 | 1]> = {
  nw: [-1, -1],
  n: [0, -1],
  ne: [1, -1],
  e: [1, 0],
  se: [1, 1],
  s: [0, 1],
  sw: [-1, 1],
  w: [-1, 0],
};

const HANDLE_STYLE: Record<HandleDir, CSSProperties> = {
  nw: { left: -5, top: -5, cursor: 'nwse-resize' },
  n: { left: '50%', top: -5, transform: 'translateX(-50%)', cursor: 'ns-resize' },
  ne: { right: -5, top: -5, cursor: 'nesw-resize' },
  e: { right: -5, top: '50%', transform: 'translateY(-50%)', cursor: 'ew-resize' },
  se: { right: -5, bottom: -5, cursor: 'nwse-resize' },
  s: { left: '50%', bottom: -5, transform: 'translateX(-50%)', cursor: 'ns-resize' },
  sw: { left: -5, bottom: -5, cursor: 'nesw-resize' },
  w: { left: -5, top: '50%', transform: 'translateY(-50%)', cursor: 'ew-resize' },
};

const HANDLES: HandleDir[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

const MIN_W = 24;
const MIN_H = 14;

const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(Math.max(v, lo), Math.max(lo, hi));

interface DragState {
  kind: 'move' | 'resize';
  id: string;
  dir: HandleDir;
  startPX: number;
  startPY: number;
  ox: number;
  oy: number;
  ow: number;
  oh: number;
  started?: boolean;
}

function textStyle(el: EditorElement): CSSProperties {
  const isBlock = el.type === 'paragraph';
  return {
    fontFamily: el.fontFamily ? `'${el.fontFamily}', sans-serif` : undefined,
    fontSize: el.fontSize ? `${el.fontSize}px` : undefined,
    fontWeight: el.bold ? 700 : 400,
    fontStyle: el.italic ? 'italic' : 'normal',
    textDecoration: el.underline ? 'underline' : 'none',
    textAlign: el.align ?? 'left',
    lineHeight: el.lineHeight ?? (isBlock ? 1.6 : 1.35),
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  };
}

export interface SheetProps {
  elements: EditorElement[];
  pageHeight?: number;
  selectedId: string | null;
  editingId: string | null;
  zoom: number;
  preview: boolean;
  onSelect: (id: string | null) => void;
  onMove: (id: string, x: number, y: number) => void;
  onResize: (
    id: string,
    patch: { x?: number; y?: number; width?: number; height?: number },
  ) => void;
  onEditStart: (id: string) => void;
  onEditChange: (id: string, text: string, richHtml?: string) => void;
  onEditEnd: () => void;
  onCellChange: (id: string, r: number, c: number, value: string) => void;
  onImageUpload: (id: string) => void;
  onDropAdd: (
    kind: PaletteAddKind,
    mergeField: string | undefined,
    x: number,
    y: number,
  ) => void;
}

function InlineRichEditor({
  el,
  onChange,
  onEnd,
}: {
  el: EditorElement;
  onChange: (text: string, richHtml: string) => void;
  onEnd: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.innerHTML = getElementHtml(el);
    node.focus();
    // Place cursor at end on open.
    try {
      const range = document.createRange();
      range.selectNodeContents(node);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el.id]);

  const emit = (node: HTMLElement) => {
    const clean = sanitizeRichHtml(node.innerHTML);
    onChange(htmlToPlainText(clean), clean);
  };

  return (
    <div
      ref={ref}
      className="te-editarea"
      style={{
        ...textStyle(el),
        cursor: 'text',
        userSelect: 'text',
        caretColor: '#181b21',
        whiteSpace: 'pre-wrap',
      }}
      contentEditable
      suppressContentEditableWarning
      data-te-richtext="true"
      onInput={(e) => emit(e.currentTarget)}
      onBlur={onEnd}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.ctrlKey || e.metaKey) {
          const k = e.key.toLowerCase();
          if (k === 'b' || k === 'i' || k === 'u') {
            e.preventDefault();
            document.execCommand(k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'underline');
            emit(e.currentTarget);
            return;
          }
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          e.currentTarget.blur();
          return;
        }
        if (e.key === 'Enter' && el.type !== 'paragraph' && !e.shiftKey) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}

export function Sheet({
  elements,
  pageHeight = PAGE_H,
  selectedId,
  editingId,
  zoom,
  preview,
  onSelect,
  onMove,
  onResize,
  onEditStart,
  onEditChange,
  onEditEnd,
  onCellChange,
  onImageUpload,
  onDropAdd,
}: SheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);

  const toDoc = (clientX: number, clientY: number): { x: number; y: number } => {
    const r = sheetRef.current?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0 };
    return {
      x: (clientX - r.left) / zoom,
      y: (clientY - r.top) / zoom,
    };
  };

  const guide = (e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSelect(null);
  };

  const startMove = (e: ReactPointerEvent, el: EditorElement) => {
    if (preview) return;
    if (editingId && editingId === el.id) return;
    onSelect(el.id);
    const p = toDoc(e.clientX, e.clientY);
    dragRef.current = {
      kind: 'move',
      id: el.id,
      dir: 'se',
      startPX: p.x,
      startPY: p.y,
      ox: el.x,
      oy: el.y,
      ow: el.width,
      oh: el.height,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const startResize = (
    e: ReactPointerEvent,
    el: EditorElement,
    dir: HandleDir,
  ) => {
    if (preview) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect(el.id);
    const p = toDoc(e.clientX, e.clientY);
    dragRef.current = {
      kind: 'resize',
      id: el.id,
      dir,
      startPX: p.x,
      startPY: p.y,
      ox: el.x,
      oy: el.y,
      ow: el.width,
      oh: el.height,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onMoveMove = (e: ReactPointerEvent) => {
    const d = dragRef.current;
    if (!d || d.kind !== 'move') return;
    const p = toDoc(e.clientX, e.clientY);
    const dx = p.x - d.startPX;
    const dy = p.y - d.startPY;
    // Small drag threshold so clicking/double-clicking to edit never shifts the box.
    if (!d.started && Math.hypot(dx, dy) < 4) return;
    d.started = true;
    const maxX = Math.max(0, PAGE_W - d.ow);
    const maxY = Math.max(0, pageHeight - d.oh);
    onMove(
      d.id,
      clamp(d.ox + dx, 0, maxX),
      clamp(d.oy + dy, 0, maxY),
    );
  };

  const onResizeMove = (e: ReactPointerEvent) => {
    const d = dragRef.current;
    if (!d || d.kind !== 'resize') return;
    const p = toDoc(e.clientX, e.clientY);
    const [vx, vy] = HANDLE_VEC[d.dir];
    let nx = d.ox;
    let ny = d.oy;
    let w = d.ow;
    let h = d.oh;
    const dx = p.x - d.startPX;
    const dy = p.y - d.startPY;
    if (vx === -1) {
      nx = clamp(d.ox + dx, 0, d.ox + d.ow - MIN_W);
      w = d.ow + (d.ox - nx);
    } else if (vx === 1) {
      w = clamp(d.ow + dx, MIN_W, PAGE_W - d.ox);
    }
    if (vy === -1) {
      ny = clamp(d.oy + dy, 0, d.oy + d.oh - MIN_H);
      h = d.oh + (d.oy - ny);
    } else if (vy === 1) {
      h = clamp(d.oh + dy, MIN_H, pageHeight - d.oy);
    }
    onResize(d.id, { x: nx, y: ny, width: w, height: h });
  };

  const endDrag = (e: ReactPointerEvent) => {
    dragRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const onDragOver = (e: React.DragEvent) => {
    if (preview) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const onDrop = (e: React.DragEvent) => {
    if (preview) return;
    e.preventDefault();
    const raw = e.dataTransfer.getData('application/json');
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as {
        kind: PaletteAddKind;
        mergeField?: string;
      };
      const p = toDoc(e.clientX, e.clientY);
      onDropAdd(
        parsed.kind,
        parsed.mergeField,
        clamp(p.x, 24, PAGE_W - 24),
        clamp(p.y, 24, pageHeight - 24),
      );
    } catch {
      /* not our payload */
    }
  };

  const renderContent = (el: EditorElement) => {
    console.log('[DEBUG Sheet renderContent]', { id: el.id, type: el.type, content: el.content });
    switch (el.type) {
      case 'text':
      case 'heading':
      case 'paragraph':
        if (editingId === el.id) {
          return (
            <InlineRichEditor
              el={el}
              onChange={(text, richHtml) => onEditChange(el.id, text, richHtml)}
              onEnd={onEditEnd}
            />
          );
        }
        return (
          <div
            className="te-el-text"
            style={textStyle(el)}
            dangerouslySetInnerHTML={{
              __html: (el.richHtml || el.text || '').length ? getElementHtml(el) : '&nbsp;',
            }}
          />
        );
      case 'merge':
        return (
          <div className={preview ? 'te-merge te-merge-preview' : 'te-merge'}>
            {`{{${el.mergeField || ''}}}`}
          </div>
        );
      case 'image':
        if (el.src) {
          return (
            <img
              src={el.src}
              alt=""
              className="te-el-img"
              draggable={false}
            />
          );
        }
        if (preview) {
          return <div className="te-img-ph te-img-ph-preview">Image</div>;
        }
        return (
          <div className="te-img-ph">
            <span>Image</span>
            <button
              className="btn ghost sm"
              onClick={(e) => {
                e.stopPropagation();
                onImageUpload(el.id);
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              Upload image
            </button>
          </div>
        );
      case 'table': {
        const rows = el.cells ?? [];
        const cols = el.cols ?? 1;
        return (
          <div
            className="te-table"
            style={{ gridTemplateColumns: `repeat(${Math.max(1, cols)}, 1fr)` }}
          >
            {rows.map((row, r) =>
              row.map((cell, c) =>
                preview ? (
                  <div className="te-tcell" key={`${r}-${c}`}>
                    {cell}
                  </div>
                ) : (
                  <input
                    key={`${r}-${c}`}
                    className="te-tcell te-tcell-input"
                    value={cell}
                    placeholder=""
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) => onCellChange(el.id, r, c, e.target.value)}
                  />
                ),
              ),
            )}
          </div>
        );
      }
      case 'divider':
        return (
          <div
            className="te-divider"
            style={{ height: Math.max(1, Math.min(el.height - 6, 8) || 2) }}
          />
        );
      case 'signature':
      case 'initials':
      case 'date':
        return (
          <div className="te-sign">
            <div
              style={{
                fontSize: 9,
                color: '#666',
                position: 'absolute',
                bottom: 2,
                left: 4,
                zIndex: 5,
              }}
            >
              CONTENT: {el.content ?? 'undefined'}
            </div>
            {el.content?.trim() ? (
              <div className="te-sign-content">{el.content}</div>
            ) : (
              <div className="te-sign-label">
                [ {el.label ?? defaultSignLabel(el.type)} ]
                {el.required ? <span className="te-sign-req">*</span> : null}
              </div>
            )}
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div
      ref={sheetRef}
      className={`te-sheet ${preview ? 'te-sheet-preview' : ''} ${
        editingId ? 'te-sheet-editing' : ''
      } ${pageHeight > PAGE_H ? 'te-sheet-multipage' : ''}`}
      style={{ width: PAGE_W, height: pageHeight, transform: `scale(${zoom})` }}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) guide(e);
      }}
    >
      <div className="te-margin" aria-hidden />
      {elements.map((el) => {
        const selected = !preview && selectedId === el.id;
        const isEditing = !preview && editingId === el.id;
        const isTextEl =
          el.type === 'text' || el.type === 'heading' || el.type === 'paragraph';
        const isPageBg =
          el.type === 'image' &&
          (el.pageBackground ||
            (el.x === 0 &&
              el.y === 0 &&
              el.width >= PAGE_W - 2 &&
              el.height >= 100));
        const cursor = isEditing
          ? 'text'
          : isTextEl
            ? 'text'
            : selected && !isPageBg
              ? 'move'
              : 'default';
        return (
          <div
            key={el.id}
            className={`te-el ${selected ? 'te-selected' : ''} ${
              isEditing ? 'te-editing' : ''
            }`}
            style={{
              left: el.x,
              top: el.y,
              width: el.width,
              height: el.height,
              cursor,
              zIndex: isPageBg ? 0 : isEditing ? 30 : selected ? 20 : 2,
            }}
            onPointerDown={(e) => startMove(e, el)}
            onPointerMove={onMoveMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (preview) return;
              if (isTextEl) {
                onSelect(el.id);
                onEditStart(el.id);
              }
            }}
          >
            {renderContent(el)}
            {selected &&
              !isEditing &&
              HANDLES.map((dir) => (
                <div
                  key={dir}
                  className="te-handle"
                  style={{ ...HANDLE_STYLE[dir], zIndex: 30 }}
                  onPointerDown={(e) => startResize(e, el, dir)}
                  onPointerMove={onResizeMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                />
              ))}
          </div>
        );
      })}
    </div>
  );
}