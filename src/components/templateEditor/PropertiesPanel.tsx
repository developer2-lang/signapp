import type { EditorElement, EditorAlign, SigningFieldType } from '../../types/template-editor';
import { FONTS, defaultSignLabel, typeLabel } from './editorModel';

interface PropertiesPanelProps {
  element: EditorElement | null;
  onUpdate: (id: string, patch: Partial<EditorElement>) => void;
  onDelete: (id: string) => void;
  onImageUpload: (id: string) => void;
}

function Prop({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="te-prop">
      <div className="te-prop-label">{label}</div>
      <div className="te-prop-val">{children}</div>
    </div>
  );
}

function NumberInput({
  value,
  onChange,
  step,
}: {
  value: number;
  onChange: (n: number) => void;
  step?: number;
}) {
  return (
    <input
      type="number"
      step={step ?? 1}
      value={value}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

function BoolChip({
  active,
  label,
  onToggle,
}: {
  active?: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`te-chip ${active ? 'on' : ''}`}
      onClick={onToggle}
      style={{ fontWeight: active ? 700 : 500 }}
    >
      {label}
    </button>
  );
}

const RECIPIENTS = ['Signer 1', 'Signer 2', 'Signer 3', 'Signer 4', 'Countersignatory'];

const ALIGNS: EditorAlign[] = ['left', 'center', 'right', 'justify'];

function reslice(cells: string[][], rows: number, cols: number): string[][] {
  const next: string[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ''),
  );
  (cells ?? []).forEach((r, ri) =>
    r.forEach((c, ci) => {
      if (ri < rows && ci < cols) next[ri][ci] = c;
    }),
  );
  return next;
}

export function PropertiesPanel({
  element,
  onUpdate,
  onDelete,
  onImageUpload,
}: PropertiesPanelProps) {
  if (!element) {
    return (
      <div className="card te-panel">
        <div style={{ fontWeight: 700, marginBottom: 10 }}>Properties</div>
        <p className="muted">Select an element to edit its properties.</p>
      </div>
    );
  }

  const patch = (p: Partial<EditorElement>) => onUpdate(element.id, p);
  const textType = element.type === 'text' || element.type === 'heading' || element.type === 'paragraph';

  return (
    <div className="card te-panel">
      <div
        style={{
          fontWeight: 700,
          marginBottom: 4,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <span>Properties</span>
        <span className="pill draft">{typeLabel(element.type)}</span>
      </div>
      <p className="muted" style={{ marginBottom: 12 }}>
        Changes apply immediately.
      </p>

      {textType && (
        <>
          <div className="te-prop te-prop-grow">
            <div className="te-prop-label">Text</div>
            <textarea
              rows={4}
              value={element.text ?? ''}
              onChange={(e) => patch({ text: e.target.value })}
            />
          </div>
          <Prop label="Font">
            <select
              value={element.fontFamily ?? 'Arial'}
              onChange={(e) => patch({ fontFamily: e.target.value })}
            >
              {FONTS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </Prop>
          <Prop label="Font size">
            <NumberInput value={element.fontSize ?? 13} onChange={(n) => patch({ fontSize: n })} />
          </Prop>
          <div className="te-chip-row">
            <BoolChip
              active={element.bold}
              label="B"
              onToggle={() => patch({ bold: !element.bold })}
            />
            <BoolChip
              active={element.italic}
              label="I"
              onToggle={() => patch({ italic: !element.italic })}
            />
            <BoolChip
              active={element.underline}
              label="U"
              onToggle={() => patch({ underline: !element.underline })}
            />
          </div>
          <Prop label="Alignment">
            <select
              value={element.align ?? 'left'}
              onChange={(e) => patch({ align: e.target.value as EditorAlign })}
            >
              {ALIGNS.map((a) => (
                <option key={a} value={a}>
                  {a[0].toUpperCase() + a.slice(1)}
                </option>
              ))}
            </select>
          </Prop>
          {element.type === 'paragraph' && (
            <Prop label="Line height">
              <NumberInput
                value={element.lineHeight ?? 1.6}
                step={0.1}
                onChange={(n) => patch({ lineHeight: n })}
              />
            </Prop>
          )}
        </>
      )}

      {element.type === 'merge' && (
        <>
          <Prop label="Field">
            <div className="mono te-field-token">{element.text ?? ''}</div>
          </Prop>
          <Prop label="Font size">
            <NumberInput value={element.fontSize ?? 13} onChange={(n) => patch({ fontSize: n })} />
          </Prop>
          <Prop label="Font">
            <select
              value={element.fontFamily ?? 'IBM Plex Mono'}
              onChange={(e) => patch({ fontFamily: e.target.value })}
            >
              {['IBM Plex Mono', ...FONTS].map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </Prop>
        </>
      )}

      {element.type === 'image' && (
        <>
          {element.src ? (
            <div className="te-img-prop-preview">
              <img src={element.src} alt="element" />
            </div>
          ) : (
            <p className="muted" style={{ marginBottom: 10 }}>
              No image selected yet.
            </p>
          )}
          <button className="btn ghost sm" onClick={() => onImageUpload(element.id)}>
            {element.src ? 'Replace image' : 'Upload image'}
          </button>
          {element.src && (
            <button
              className="btn ghost sm"
              style={{ marginLeft: 8 }}
              onClick={() => patch({ src: '' })}
            >
              Remove
            </button>
          )}
          <Prop label="Width">
            <NumberInput value={element.width} onChange={(n) => patch({ width: Math.max(20, n) })} />
          </Prop>
          <Prop label="Height">
            <NumberInput value={element.height} onChange={(n) => patch({ height: Math.max(20, n) })} />
          </Prop>
        </>
      )}

      {element.type === 'table' && (
        <>
          <Prop label="Rows">
            <NumberInput
              value={element.rows ?? 1}
              onChange={(n) => {
                const rows = Math.max(1, Math.min(40, n));
                patch({ rows, cells: reslice(element.cells ?? [], rows, element.cols ?? 1) });
              }}
            />
          </Prop>
          <Prop label="Columns">
            <NumberInput
              value={element.cols ?? 1}
              onChange={(n) => {
                const cols = Math.max(1, Math.min(12, n));
                patch({ cols, cells: reslice(element.cells ?? [], element.rows ?? 1, cols) });
              }}
            />
          </Prop>
          <Prop label="Width">
            <NumberInput value={element.width} onChange={(n) => patch({ width: Math.max(40, n) })} />
          </Prop>
          <p className="muted" style={{ marginTop: 4 }}>
            Click any cell on the page to edit its text.
          </p>
        </>
      )}

      {(element.type === 'signature' ||
        element.type === 'initials' ||
        element.type === 'date') && (
        <>
          <Prop label="Field type">
            <select
              value={element.type}
              onChange={(e) => {
                const next = e.target.value as SigningFieldType;
                const current = element.type as SigningFieldType;
                patch({
                  type: next,
                  label:
                    !element.label || element.label === defaultSignLabel(current)
                      ? defaultSignLabel(next)
                      : element.label,
                });
              }}
            >
              <option value="signature">Signature</option>
              <option value="initials">Initials</option>
              <option value="date">Date Signed</option>
            </select>
          </Prop>
          <div className="te-prop te-prop-grow">
            <div className="te-prop-label">Text inside field</div>
            <input
              type="text"
              value={element.content ?? ''}
              onChange={(e) => {
                console.log('[DEBUG PropertiesPanel] onChange content, element before update:', {
                  id: element.id,
                  type: element.type,
                  content: element.content,
                });
                console.log('[DEBUG PropertiesPanel] value entered in Text inside field:', e.target.value);
                patch({ content: e.target.value });
              }}
              placeholder={defaultSignLabel(element.type)}
            />
          </div>
          <div className="te-prop te-prop-grow">
            <div className="te-prop-label">Label</div>
            <input
              type="text"
              value={element.label ?? defaultSignLabel(element.type)}
              onChange={(e) => patch({ label: e.target.value })}
              placeholder={defaultSignLabel(element.type)}
            />
          </div>
          <Prop label="Signer / recipient">
            <select
              value={element.recipient ?? 'Signer 1'}
              onChange={(e) => patch({ recipient: e.target.value })}
            >
              {RECIPIENTS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </Prop>
          <div className="te-chip-row">
            <span
              className={`te-chip ${element.required ? 'on' : ''}`}
              onClick={() => patch({ required: !element.required })}
              role="button"
              tabIndex={0}
            >
              {element.required ? 'Required ✓' : 'Required'}
            </span>
          </div>
        </>
      )}

      {element.type !== 'image' && element.type !== 'table' && (
        <>
          <Prop label="Width">
            <NumberInput value={element.width} onChange={(n) => patch({ width: Math.max(20, n) })} />
          </Prop>
          <Prop label="Height">
            <NumberInput value={element.height} onChange={(n) => patch({ height: Math.max(12, n) })} />
          </Prop>
        </>
      )}

      <div className="te-divider" style={{ margin: '10px 0' }} />

      <Prop label="Position X">
        <NumberInput value={element.x} onChange={(n) => patch({ x: Math.max(0, n) })} />
      </Prop>
      <Prop label="Position Y">
        <NumberInput value={element.y} onChange={(n) => patch({ y: Math.max(0, n) })} />
      </Prop>

      <button className="btn danger sm" style={{ marginTop: 12 }} onClick={() => onDelete(element.id)}>
        Delete {typeLabel(element.type)}
      </button>
    </div>
  );
}