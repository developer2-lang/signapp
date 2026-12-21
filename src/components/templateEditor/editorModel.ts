import { uid } from '../../lib/utils';
import type {
  EditorAlign,
  EditorElement,
  EditorElementType,
  SigningFieldType,
  TemplateEditorLayout,
} from '../../types/template-editor';

/** A4 page size in px @ 96 dpi. The editor works in these units. */
export const PAGE_W = 794;
export const PAGE_H = 1123;

export interface MergeFieldDef {
  name: string;
  hint: string;
}

/**
 * Merge-field catalog. The editor always renders these as {{field}} tokens so
 * they stay 100% compatible with the existing detectMergeFields()/mergeBody()
 * envelope pipeline. The first four are the primary quick-access fields; the
 * rest are available under "More".
 */
export const MERGE_FIELDS: MergeFieldDef[] = [
  { name: 'name', hint: 'Recipient full name' },
  { name: 'address', hint: 'Recipient address' },
  { name: 'designation', hint: 'Designation / role' },
  { name: 'company', hint: 'Company name' },
  { name: 'issue_date', hint: 'Date of issue' },
  { name: 'joining_date', hint: 'Date of joining' },
  { name: 'ctc', hint: 'CTC amount' },
  { name: 'ctc_words', hint: 'CTC in words' },
  { name: 'probation_months', hint: 'Probation period' },
  { name: 'notice_days', hint: 'Notice period' },
  { name: 'work_location', hint: 'Work location' },
  { name: 'email', hint: 'Recipient email' },
  { name: 'vendor_entity', hint: 'Vendor entity' },
  { name: 'company_address', hint: 'Company address' },
  { name: 'reporting_to', hint: 'Reporting manager' },
];

export const PRIMARY_MERGE_FIELDS = ['name', 'address', 'designation', 'company'];

export const FONTS = [
  'Arial',
  'Roboto',
  'Inter',
  'Poppins',
  'Times New Roman',
  'Georgia',
  'Merriweather',
  'Lora',
  'Playfair Display',
  'Verdana',
  'Tahoma',
  'Trebuchet MS',
  'Courier New',
  'Space Grotesk',
  // Handwriting / script fonts
  'Caveat',
  'Dancing Script',
  'Pacifico',
  'Great Vibes',
];

const clampText = (s: string, n: number): string =>
  s.length > n ? s.slice(0, n) : s;

/** Default display label for a signing-field element. */
export function defaultSignLabel(type: SigningFieldType): string {
  switch (type) {
    case 'signature':
      return 'Signature';
    case 'initials':
      return 'Initials';
    case 'date':
      return 'Date Signed';
    default:
      return type;
  }
}

/** Create a brand-new element with sensible defaults for its type. */
export function createElement(
  type: EditorElementType,
  x: number,
  y: number,
  mergeField?: string,
): EditorElement {
  const base = { id: uid('el'), type, x, y, width: 300, height: 40 };
  switch (type) {
    case 'text':
      return {
        ...base,
        width: 340,
        height: 34,
        text: clampText('Text', 2000),
        fontSize: 13,
        bold: false,
        italic: false,
        underline: false,
        align: 'left',
        fontFamily: 'Arial',
      };
    case 'heading':
      return {
        ...base,
        width: 520,
        height: 42,
        text: clampText('Heading', 2000),
        fontSize: 20,
        bold: true,
        italic: false,
        underline: false,
        align: 'left',
        fontFamily: 'Arial',
      };
    case 'paragraph':
      return {
        ...base,
        width: 540,
        height: 90,
        text: clampText('Paragraph — click to edit, then drag to move.', 4000),
        fontSize: 13,
        bold: false,
        italic: false,
        underline: false,
        align: 'left',
        fontFamily: 'Arial',
        lineHeight: 1.6,
      };
    case 'merge': {
      const field = mergeField || 'name';
      return {
        ...base,
        width: Math.max(120, 34 + field.length * 8.4),
        height: 30,
        mergeField: field,
        text: `{{${field}}}`,
        fontSize: 13,
        bold: false,
        align: 'left',
      };
    }
    case 'image':
      return { ...base, width: 240, height: 150, src: '', align: 'left' };
    case 'table': {
      const rows = 3;
      const cols = 3;
      const el = createTableElement(base, rows, cols);
      // Preserve the original default dimensions for the plain 3×3 table
      // used when adding via drag-and-drop.
      el.width = 520;
      el.height = 150;
      return el;
    }
    case 'divider':
      return { ...base, width: 520, height: 8 };
    case 'signature':
      return {
        ...base,
        width: 220,
        height: 90,
        required: true,
        recipient: 'Signer 1',
        label: defaultSignLabel('signature'),
        content: '',
      };
    case 'initials':
      return {
        ...base,
        width: 130,
        height: 44,
        required: false,
        recipient: 'Signer 1',
        label: defaultSignLabel('initials'),
        content: '',
      };
    case 'date':
      return {
        ...base,
        width: 150,
        height: 32,
        required: false,
        recipient: 'Signer 1',
        label: defaultSignLabel('date'),
        content: '',
      };
    default:
      return base;
  }
}

/**
 * Create a table element with the given number of rows and columns.
 * Rows are clamped to 1–40 and columns to 1–12 to match the properties
 * panel limits.
 */
export function createTableElement(
  base: { id: string; type: EditorElementType; x: number; y: number; width: number; height: number },
  rows: number,
  cols: number,
): EditorElement {
  const r = Math.max(1, Math.min(40, Math.round(rows)));
  const c = Math.max(1, Math.min(12, Math.round(cols)));
  return {
    ...base,
    width: 520,
    height: Math.max(60, r * 34 + 12),
    cols: c,
    rows: r,
    cells: Array.from({ length: r }, () =>
      Array.from({ length: c }, () => ''),
    ),
  };
}

/** Deep-copy an element (table cells must be copied cell by cell). */
export function cloneElement(el: EditorElement): EditorElement {
  return {
    ...el,
    cells: el.cells ? el.cells.map((row) => [...row]) : undefined,
  };
}

export function cloneLayout(l: TemplateEditorLayout): TemplateEditorLayout {
  return {
    ...l,
    elements: l.elements.map(cloneElement),
  };
}

export function alignLabel(a: EditorAlign): string {
  return a === 'center' ? 'Center' : a === 'right' ? 'Right' : a === 'justify' ? 'Justify' : 'Left';
}

/**
 * Regenerate the plain-text template body from the visual layout.
 *
 * This is the bridge that keeps the existing envelope/signing/PDF pipeline
 * working: text/heading/paragraph/merge elements are flattened, in top-to-bottom
 * order, with merge fields emitted as {{field}} tokens. Nothing about
 * detectMergeFields(), mergeBody(), createEnvelope() or the PDF renderer
 * changes.
 */
export function bodyFromElements(elements: EditorElement[]): string {
  const inOrder = [...elements].sort((a, b) => a.y - b.y || a.x - b.x);
  const blocks: string[] = [];
  for (const el of inOrder) {
    if (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph') {
      const t = (el.text ?? '').trim();
      if (t) blocks.push(t);
    } else if (el.type === 'merge') {
      blocks.push(`{{${el.mergeField || ''}}}`);
    } else if (el.type === 'table') {
      const rows = el.cells ?? [];
      rows.forEach((row) => {
        const cells =
          row
            .map((c) => (c ?? '').replace(/\s+/g, ' ').trim())
            .filter(Boolean)
            .join('  |  ') || ' ';
        blocks.push(cells);
      });
    }
  }
  return blocks.join('\n\n');
}

/** Simple label used in the left panel and properties. */
export function typeLabel(type: EditorElementType): string {
  switch (type) {
    case 'text':
      return 'Text';
    case 'heading':
      return 'Heading';
    case 'paragraph':
      return 'Paragraph';
    case 'merge':
      return 'Merge field';
    case 'image':
      return 'Image';
    case 'table':
      return 'Table';
    case 'divider':
      return 'Divider';
    case 'signature':
      return 'Signature';
    case 'initials':
      return 'Initials';
    case 'date':
      return 'Date Signed';
    default:
      return type;
  }
}