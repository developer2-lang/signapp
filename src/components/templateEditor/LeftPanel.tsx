import { useState } from 'react';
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
  const visibleFields = showMore ? MERGE_FIELDS : MERGE_FIELDS.filter((f) => PRIMARY_MERGE_FIELDS.includes(f.name));

  return (
    <div className="card te-panel">
      <div style={{ fontWeight: 700, marginBottom: 10 }}>Elements</div>
      {ELEMENT_ITEMS.map((item) =>
        item.kind === 'table' ? (
          <div key={item.kind}>
            <div
              className="te-item"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/json', dragPayload(item.kind));
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => setShowTablePicker((v) => !v)}
              title="Click to choose size · or drag onto the document"
            >
              {item.label}
            </div>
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
                  A real editable table appears on the document. Click any cell
                  to type inside it.
                </p>
              </div>
            )}
          </div>
        ) : (
          <div
            key={item.kind}
            className="te-item"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('application/json', dragPayload(item.kind));
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => onAdd(item.kind)}
            title="Click to add · or drag onto the document"
          >
            {item.label}
          </div>
        ),
      )}

      <div style={{ fontWeight: 700, margin: '18px 0 10px' }}>
        Merge fields
      </div>
      {visibleFields.map((f) => (
        <div
          key={f.name}
          className="te-item te-token"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(
              'application/json',
              dragPayload('merge', f.name),
            );
            e.dataTransfer.effectAllowed = 'copy';
          }}
          onClick={() => onAdd('merge', f.name)}
          title={`Insert {{${f.name}}} — click to add · or drag onto the document`}
        >
          {`{{${f.name}}}`}
        </div>
      ))}
      <button
        className="btn ghost sm te-more"
        onClick={() => setShowMore((v) => !v)}
        style={{ marginTop: 8 }}
      >
        {showMore ? 'Show fewer fields' : `More merge fields (${MERGE_FIELDS.length - PRIMARY_MERGE_FIELDS.length})`}
      </button>

      <div style={{ fontWeight: 700, margin: '18px 0 10px' }}>
        Signing fields
      </div>
      {SIGNING_ITEMS.map((item) => (
        <div
          key={item.kind}
          className="te-item"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('application/json', dragPayload(item.kind));
            e.dataTransfer.effectAllowed = 'copy';
          }}
          onClick={() => onAdd(item.kind)}
          title="Click to add · or drag onto the document"
        >
          {item.label}
        </div>
      ))}

      <p className="muted" style={{ marginTop: 14, lineHeight: 1.5 }}>
        Click an item to add it to the page, or drag it onto the A4 document to
        place it at that spot.
      </p>
    </div>
  );
}