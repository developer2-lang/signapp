import { useState, type ReactNode } from 'react';
import type { EditorElementType } from '../../types/template-editor';
import {
  MERGE_FIELDS,
  PRIMARY_MERGE_FIELDS,
} from './editorModel';

export type PaletteAddKind = EditorElementType | 'merge';

interface PaletteItem {
  kind: EditorElementType;
  label: string;
}

const ELEMENT_ITEMS: PaletteItem[] = [
  { kind: 'text', label: 'Text' },
  { kind: 'heading', label: 'Heading' },
  { kind: 'paragraph', label: 'Paragraph' },
  { kind: 'image', label: 'Image' },
  { kind: 'table', label: 'Table' },
  { kind: 'divider', label: 'Divider' },
];

const SIGNING_ITEMS: PaletteItem[] = [
  { kind: 'signature', label: 'Signature' },
  { kind: 'initials', label: 'Initials' },
  { kind: 'date', label: 'Date Signed' },
];

const LAYOUT_BLOCKS = [
  { cols: 1, label: '1 Column' },
  { cols: 2, label: '2 Columns' },
  { cols: 3, label: '3 Columns' },
];

function ItemIcon({ kind }: { kind: EditorElementType | 'merge' }) {
  const accent = '#1d4ed8';
  const slate = '#1f2937';
  switch (kind) {
    case 'text':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M5 6h14M12 6v12M8.5 18h7M5 6v2.5M19 6v2.5" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'heading':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M6 5v14M18 5v14M6 12h12" stroke={accent} strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      );
    case 'paragraph':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M4 7h16M4 12h16M4 17h10" stroke={slate} strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      );
    case 'image':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
          <rect x="3" y="4" width="18" height="16" rx="2.5" stroke={accent} strokeWidth="1.9" />
          <circle cx="8.5" cy="9.5" r="1.6" fill={accent} />
          <path d="M4 17l5-5 4 4 3-3 4 4" stroke={accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'table':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
          <rect x="3" y="4" width="18" height="16" rx="2" stroke={slate} strokeWidth="1.8" />
          <path d="M3 10h18M3 15h18M9 4v16M15 4v16" stroke={slate} strokeWidth="1.5" />
        </svg>
      );
    case 'divider':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M4 12h16" stroke={slate} strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'signature':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M4 18h16M6 15c1.2-3 2.5-7 3.8-7 1.3 0 0 5.5 1.4 5.5 1.4 0 2.6-3.8 3.6-3.8.9 0 1 2.2 2.4 2.2.8 0 1.4-.5 2-1.2" stroke={accent} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'initials':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
          <rect x="3" y="5" width="18" height="14" rx="2.5" stroke={slate} strokeWidth="1.8" />
          <path d="M8 15l2.2-6L12.4 15M8.7 13h3M15.2 9v6M15.2 11.5c1.5-1 2.8-.2 2.8 1.2s-1.2 2.1-2.8 1.5" stroke={slate} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'date':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
          <rect x="3.5" y="5" width="17" height="15" rx="2.5" stroke={slate} strokeWidth="1.8" />
          <path d="M3.5 9.5h17M8 3.5v3M16 3.5v3M8.5 13.5h2M13.5 13.5h2M8.5 16.5h2" stroke={slate} strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
    case 'merge':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M8 4C6.5 4 6 5 6 6.5v2.8C6 10.5 5 11.5 4 12c1 .5 2 1.5 2 2.7v2.8C6 19 6.5 20 8 20M16 4c1.5 0 2 1 2 2.5v2.8c0 1.2 1 2.2 2 2.7-1 .5-2 1.5-2 2.7v2.8c0 1.5-.5 2.5-2 2.5" stroke={accent} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    default:
      return null;
  }
}

function LayoutIcon({ cols }: { cols: number }) {
  if (cols === 1) {
    return (
      <svg width="26" height="20" viewBox="0 0 26 20" fill="none" aria-hidden>
        <rect x="5" y="3" width="16" height="14" rx="2" fill="#f3f5f8" stroke="#475569" strokeWidth="1.7" />
      </svg>
    );
  }
  if (cols === 2) {
    return (
      <svg width="26" height="20" viewBox="0 0 26 20" fill="none" aria-hidden>
        <rect x="2" y="3" width="10" height="14" rx="1.8" fill="#f3f5f8" stroke="#475569" strokeWidth="1.6" />
        <rect x="14" y="3" width="10" height="14" rx="1.8" fill="#f3f5f8" stroke="#475569" strokeWidth="1.6" />
      </svg>
    );
  }
  return (
    <svg width="26" height="20" viewBox="0 0 26 20" fill="none" aria-hidden>
      <rect x="1.5" y="3" width="6.5" height="14" rx="1.5" fill="#f3f5f8" stroke="#475569" strokeWidth="1.5" />
      <rect x="9.8" y="3" width="6.5" height="14" rx="1.5" fill="#f3f5f8" stroke="#475569" strokeWidth="1.5" />
      <rect x="18" y="3" width="6.5" height="14" rx="1.5" fill="#f3f5f8" stroke="#475569" strokeWidth="1.5" />
    </svg>
  );
}

function PaletteCard({
  icon,
  label,
  mono,
  title,
  draggable,
  onDragStart,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  mono?: boolean;
  title?: string;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onClick: () => void;
}) {
  return (
    <div
      className={`te-item-card ${mono ? 'te-token' : ''}`}
      draggable={draggable}
      onDragStart={onDragStart}
      onClick={onClick}
      title={title}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
    >
      <span className="te-item-icon">{icon}</span>
      <span className="te-item-label">{label}</span>
    </div>
  );
}

function dragPayload(kind: PaletteAddKind, mergeField?: string): string {
  return JSON.stringify({ kind, mergeField });
}

const TABLE_COLS = [1, 2, 3, 4, 5];
const TABLE_ROWS = [1, 2, 3, 4, 5, 6];

export function LeftPanel({
  onAdd,
  onAddTable,
}: {
  onAdd: (kind: PaletteAddKind, mergeField?: string) => void;
  onAddTable: (rows: number, cols: number) => void;
}) {
  const [showMore, setShowMore] = useState(false);
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const visibleFields = showMore
    ? MERGE_FIELDS
    : MERGE_FIELDS.filter((f) => PRIMARY_MERGE_FIELDS.includes(f.name));

  return (
    <div className="card te-panel te-panel-modern">
      <div className="te-section-head">Elements</div>
      <div className="te-item-list">
        {ELEMENT_ITEMS.map((item) =>
          item.kind === 'table' ? (
            <div key={item.kind}>
              <PaletteCard
                icon={<ItemIcon kind={item.kind} />}
                label={item.label}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/json', dragPayload(item.kind));
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => setShowTablePicker((v) => !v)}
                title="Click to choose size · or drag onto the document"
              />
              {showTablePicker && (
                <div className="te-table-picker">
                  <div className="te-table-picker-hint">Columns</div>
                  <div className="te-table-picker-row">
                    {TABLE_COLS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`te-table-picker-btn ${tableCols === c ? 'on' : ''}`}
                        onClick={() => setTableCols(c)}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  <div className="te-table-picker-hint">Rows</div>
                  <div className="te-table-picker-row">
                    {TABLE_ROWS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        className={`te-table-picker-btn ${tableRows === r ? 'on' : ''}`}
                        onClick={() => setTableRows(r)}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn primary sm"
                    style={{ width: '100%', marginTop: 10 }}
                    onClick={() => {
                      onAddTable(tableRows, tableCols);
                      setShowTablePicker(false);
                    }}
                  >
                    Add {tableRows} × {tableCols} table
                  </button>
                  <p className="muted" style={{ fontSize: 11, marginTop: 6, lineHeight: 1.4 }}>
                    A real editable table appears on the document. Click any cell to type inside it.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <PaletteCard
              key={item.kind}
              icon={<ItemIcon kind={item.kind} />}
              label={item.label}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/json', dragPayload(item.kind));
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => onAdd(item.kind)}
              title="Click to add · or drag onto the document"
            />
          ),
        )}
      </div>

      <div className="te-panel-divider" />

      <div className="te-section-head">Layout Blocks</div>
      <div className="te-item-list">
        {LAYOUT_BLOCKS.map((blk) => (
          <PaletteCard
            key={blk.cols}
            icon={<LayoutIcon cols={blk.cols} />}
            label={blk.label}
            onClick={() => onAddTable(1, blk.cols)}
            title={`Add ${blk.label.toLowerCase()} layout block`}
          />
        ))}
      </div>

      <div className="te-panel-divider" />

      <div className="te-section-head">Merge fields</div>
      <div className="te-item-list">
        {visibleFields.map((f) => (
          <PaletteCard
            key={f.name}
            icon={<ItemIcon kind="merge" />}
            label={`{{${f.name}}}`}
            mono
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('application/json', dragPayload('merge', f.name));
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => onAdd('merge', f.name)}
            title={`Insert {{${f.name}}} — click to add · or drag onto the document`}
          />
        ))}
      </div>
      <button
        type="button"
        className="btn ghost sm te-more"
        style={{ width: '100%', justifyContent: 'center' }}
        onClick={() => setShowMore((v) => !v)}
      >
        {showMore
          ? 'Show fewer fields'
          : `More merge fields (${MERGE_FIELDS.length - PRIMARY_MERGE_FIELDS.length})`}
      </button>

      <div className="te-panel-divider" />

      <div className="te-section-head">Signing fields</div>
      <div className="te-item-list">
        {SIGNING_ITEMS.map((item) => (
          <PaletteCard
            key={item.kind}
            icon={<ItemIcon kind={item.kind} />}
            label={item.label}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('application/json', dragPayload(item.kind));
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => onAdd(item.kind)}
            title="Click to add · or drag onto the document"
          />
        ))}
      </div>

      <p className="muted" style={{ marginTop: 14, lineHeight: 1.5, fontSize: 12 }}>
        Click an item to add it to the page, or drag it onto the A4 document to place it at that spot.
      </p>
    </div>
  );
}
