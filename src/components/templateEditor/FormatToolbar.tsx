import type { EditorAlign, EditorElement } from '../../types/template-editor';
import { FONTS } from './editorModel';
import {
  getActiveOrSavedSelection,
  htmlToPlainText,
  sanitizeRichHtml,
  transformRangeCase,
  wrapRangeWithStyle,
  type InlineFormatCommand,
} from '../../lib/richText';

const FONT_SIZES = [8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 36, 42, 48];
const LINE_HEIGHTS = [1.0, 1.15, 1.25, 1.4, 1.6, 1.8, 2.0];

interface FormatToolbarProps {
  selected: EditorElement | null;
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  onUndo: () => void;
  onRedo: () => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onUpdate: (id: string, patch: Partial<EditorElement>) => void;
}

export function FormatToolbar({
  selected,
  canUndo,
  canRedo,
  zoom,
  onUndo,
  onRedo,
  onZoomOut,
  onZoomIn,
  onUpdate,
}: FormatToolbarProps) {
  const isText =
    selected?.type === 'text' ||
    selected?.type === 'heading' ||
    selected?.type === 'paragraph';

  const commitHtml = (clean: string) => {
    if (!selected) return;
    onUpdate(selected.id, { richHtml: clean, text: htmlToPlainText(clean) });
  };

  const runExec = (
    cmd: InlineFormatCommand,
    value?: string,
    fallback?: () => void,
    useSaved = false,
  ) => {
    if (!selected || !isText) return;
    const hit = getActiveOrSavedSelection(selected.id);
    if (hit && (useSaved || window.getSelection()?.isCollapsed === false)) {
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(hit.range);
        document.execCommand(cmd, false, value);
        commitHtml(sanitizeRichHtml(hit.container.innerHTML));
        return;
      }
    }
    if (fallback) fallback();
  };

  const applyInlineStyle = (
    css: Record<string, string>,
    fallback: () => void,
    useSaved = true,
  ) => {
    if (!selected || !isText) return;
    const hit = getActiveOrSavedSelection(selected.id);
    if (hit && (useSaved || window.getSelection()?.isCollapsed === false)) {
      const clean = wrapRangeWithStyle(hit.container, hit.range, css);
      commitHtml(clean);
      return;
    }
    fallback();
  };

  const applyCase = (mode: 'upper' | 'lower' | 'title') => {
    if (!selected || !isText) return;
    const hit = getActiveOrSavedSelection(selected.id);
    if (hit) {
      commitHtml(transformRangeCase(hit.container, hit.range, mode));
      return;
    }
    const raw = selected.text ?? '';
    const next =
      mode === 'upper'
        ? raw.toUpperCase()
        : mode === 'lower'
          ? raw.toLowerCase()
          : raw.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    onUpdate(selected.id, { text: next, richHtml: undefined });
  };

  const currentFont = selected?.fontFamily ?? 'Arial';
  const currentSize = Math.round(selected?.fontSize ?? 13);
  const currentAlign: EditorAlign = selected?.align ?? 'left';

  const setFontSize = (nextSize: number) => {
    if (!selected || !isText) return;
    const clamped = Math.max(6, Math.min(96, nextSize));
    applyInlineStyle(
      { 'font-size': `${clamped}px` },
      () => onUpdate(selected.id, { fontSize: clamped }),
    );
  };

  return (
    <div className="te-ribbon" role="toolbar" aria-label="Text formatting toolbar">
      <div className="te-ribbon-group">
        <button
          type="button"
          className="te-rb-btn"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          ↶
        </button>
        <button
          type="button"
          className="te-rb-btn"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
        >
          ↷
        </button>
      </div>

      <span className="te-ribbon-sep" aria-hidden />

      <div className="te-ribbon-group">
        <select
          className="te-rb-select"
          style={{ width: 150, fontFamily: `'${currentFont}', sans-serif` }}
          value={currentFont}
          disabled={!isText}
          title="Font / Handwriting style (selected words or whole block)"
          onChange={(e) => {
            const fam = e.target.value;
            applyInlineStyle(
              { 'font-family': `'${fam}', sans-serif` },
              () => onUpdate(selected!.id, { fontFamily: fam }),
            );
          }}
        >
          {FONTS.map((f) => (
            <option key={f} value={f} style={{ fontFamily: `'${f}', sans-serif` }}>
              {f}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="te-rb-btn"
          disabled={!isText}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setFontSize(currentSize - 1)}
          title="Decrease font size"
        >
          −
        </button>
        <select
          className="te-rb-select"
          style={{ width: 58 }}
          value={FONT_SIZES.includes(currentSize) ? currentSize : ''}
          disabled={!isText}
          title="Font size (selected words or whole block)"
          onChange={(e) => setFontSize(Number(e.target.value))}
        >
          {!FONT_SIZES.includes(currentSize) && (
            <option value="">{currentSize}</option>
          )}
          {FONT_SIZES.map((sz) => (
            <option key={sz} value={sz}>
              {sz}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="te-rb-btn"
          disabled={!isText}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setFontSize(currentSize + 1)}
          title="Increase font size"
        >
          +
        </button>
      </div>

      <span className="te-ribbon-sep" aria-hidden />

      <div className="te-ribbon-group">
        <button
          type="button"
          className={`te-rb-btn ${selected?.bold ? 'on' : ''}`}
          disabled={!isText}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            runExec('bold', undefined, () => onUpdate(selected!.id, { bold: !selected!.bold }))
          }
          style={{ fontWeight: 700 }}
          title="Bold (Ctrl+B)"
        >
          B
        </button>
        <button
          type="button"
          className={`te-rb-btn ${selected?.italic ? 'on' : ''}`}
          disabled={!isText}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            runExec('italic', undefined, () =>
              onUpdate(selected!.id, { italic: !selected!.italic }),
            )
          }
          style={{ fontStyle: 'italic' }}
          title="Italic (Ctrl+I)"
        >
          I
        </button>
        <button
          type="button"
          className={`te-rb-btn ${selected?.underline ? 'on' : ''}`}
          disabled={!isText}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            runExec('underline', undefined, () =>
              onUpdate(selected!.id, { underline: !selected!.underline }),
            )
          }
          style={{ textDecoration: 'underline' }}
          title="Underline (Ctrl+U)"
        >
          U
        </button>
        <button
          type="button"
          className="te-rb-btn"
          disabled={!isText}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => runExec('strikeThrough')}
          style={{ textDecoration: 'line-through' }}
          title="Strikethrough selected words"
        >
          S
        </button>
      </div>

      <span className="te-ribbon-sep" aria-hidden />

      <div className="te-ribbon-group">
        <label className="te-rb-color" title="Text color">
          <span>A</span>
          <input
            type="color"
            defaultValue="#181b21"
            disabled={!isText}
            onChange={(e) =>
              applyInlineStyle({ color: e.target.value }, () =>
                runExec('foreColor', e.target.value, undefined, true),
              )
            }
          />
        </label>
        <label className="te-rb-color te-rb-hi" title="Highlight color">
          <span>H</span>
          <input
            type="color"
            defaultValue="#fff59d"
            disabled={!isText}
            onChange={(e) =>
              applyInlineStyle({ 'background-color': e.target.value }, () =>
                runExec('hiliteColor', e.target.value, undefined, true),
              )
            }
          />
        </label>
      </div>

      <span className="te-ribbon-sep" aria-hidden />

      <div className="te-ribbon-group">
        {(['left', 'center', 'right', 'justify'] as EditorAlign[]).map((a) => (
          <button
            key={a}
            type="button"
            className={`te-rb-btn ${currentAlign === a ? 'on' : ''}`}
            disabled={!isText}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onUpdate(selected!.id, { align: a })}
            title={`Align ${a}`}
          >
            {a === 'left' ? '⫷' : a === 'center' ? '⫶' : a === 'right' ? '⫸' : '☰'}
          </button>
        ))}

        <select
          className="te-rb-select"
          style={{ width: 64 }}
          value={selected?.lineHeight ?? 1.25}
          disabled={!isText}
          title="Line spacing"
          onChange={(e) => onUpdate(selected!.id, { lineHeight: Number(e.target.value) })}
        >
          {LINE_HEIGHTS.map((lh) => (
            <option key={lh} value={lh}>
              {lh}×
            </option>
          ))}
        </select>
      </div>

      <span className="te-ribbon-sep" aria-hidden />

      <div className="te-ribbon-group">
        <button
          type="button"
          className="te-rb-btn"
          disabled={!isText}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyCase('upper')}
          title="UPPERCASE"
          style={{ fontSize: 11.5 }}
        >
          AA
        </button>
        <button
          type="button"
          className="te-rb-btn"
          disabled={!isText}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyCase('lower')}
          title="lowercase"
          style={{ fontSize: 11.5 }}
        >
          aa
        </button>
        <button
          type="button"
          className="te-rb-btn"
          disabled={!isText}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyCase('title')}
          title="Capitalize Words"
          style={{ fontSize: 11.5 }}
        >
          Aa
        </button>
        <button
          type="button"
          className="te-rb-btn"
          disabled={!isText}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (!selected) return;
            const hit = getActiveOrSavedSelection(selected.id);
            if (hit) {
              const sel = window.getSelection();
              if (sel) {
                sel.removeAllRanges();
                sel.addRange(hit.range);
                document.execCommand('removeFormat');
                commitHtml(sanitizeRichHtml(hit.container.innerHTML));
              }
            } else {
              onUpdate(selected.id, {
                richHtml: undefined,
                bold: false,
                italic: false,
                underline: false,
              });
            }
          }}
          title="Clear formatting"
          style={{ fontSize: 11.5 }}
        >
          Tx
        </button>
      </div>

      <div className="te-ribbon-zoom">
        <button
          type="button"
          className="te-rb-btn"
          onClick={onZoomOut}
          title="Zoom out"
        >
          −
        </button>
        <span className="mono" style={{ minWidth: 40, textAlign: 'center' }}>
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          className="te-rb-btn"
          onClick={onZoomIn}
          title="Zoom in"
        >
          +
        </button>
      </div>
    </div>
  );
}
