/**
 * Template Editor document model. This is the visual layout a template can
 * carry on top of the existing plain-text `body`. It is stored in the
 * `editor_layout` jsonb column on the existing `templates` table and is
 * entirely optional — legacy templates render exactly as they always did.
 */

export type EditorElementType =
  | 'text'
  | 'heading'
  | 'paragraph'
  | 'merge'
  | 'image'
  | 'table'
  | 'divider'
  | 'signature'
  | 'initials'
  | 'date';

export type EditorAlign = 'left' | 'center' | 'right' | 'justify';

export type SigningFieldType = 'signature' | 'initials' | 'date';

export interface EditorElement {
  id: string;
  type: EditorElementType;
  /** left edge, in page units (px @ 96 dpi) */
  x: number;
  /** top edge, in page units (px @ 96 dpi) */
  y: number;
  width: number;
  height: number;
  /** text/heading/paragraph content (also paragraph may carry merge tokens) */
  text?: string;
  /** optional sanitized inline rich HTML (bold/italic/underline/color on specific words) */
  richHtml?: string;
  /** merge element: bare field name, e.g. "name" (rendered as {{name}}) */
  mergeField?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: EditorAlign;
  fontFamily?: string;
  lineHeight?: number;
  /** image element: data URL produced by the existing compressImage helper */
  src?: string;
  /** marks a rendered PDF page image as a page background */
  pageBackground?: boolean;
  /** table element dimensions */
  cols?: number;
  rows?: number;
  /** table element cell contents, row-major */
  cells?: string[][];
  /** signing-field elements */
  required?: boolean;
  /** display hint for which recipient slot the field belongs to */
  recipient?: string;
  /** signing-field elements: display name shown on the canvas and below the signing area (defaults to the field type name) */
  label?: string;
  /**
   * signing-field elements: static placeholder/instruction text rendered INSIDE
   * the field on the canvas (for example "Authorized Signatory" inside a
   * Signature field). Distinct from `label` and from the signer-facing
   * signature value; it is purely template/editor decoration and is never
   * used as the signer's signature.
   */
  content?: string;
}

export interface TemplateEditorLayout {
  version: 1;
  pageWidth: number;
  pageHeight: number;
  elements: EditorElement[];
}