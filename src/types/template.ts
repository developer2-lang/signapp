import type { TemplateEditorLayout } from './template-editor';

export type TemplateKind = 'employee' | 'vendor';

export interface Template {
  id: string;
  name: string;
  kind: TemplateKind;
  body: string;
  /** optional banner letterhead that overrides the company default */
  letterhead: string | null;
  /** optional original uploaded document file (Supabase Storage path) */
  originalFilePath?: string | null;
  /** optional original uploaded document filename */
  originalFilename?: string | null;
  /** optional original uploaded document MIME type */
  originalMimeType?: string | null;
  /** optional original uploaded document size in bytes */
  fileSize?: number | null;
  /** optional visual layout produced by the Template Editor (newer templates) */
  layout?: TemplateEditorLayout | null;
}
