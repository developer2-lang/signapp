import { supabase } from '../lib/supabaseClient';
import mammoth from 'mammoth/mammoth.browser';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';

import type { Template, TemplateKind } from '../types/template';
import type { TemplateEditorLayout } from '../types/template-editor';
import { getTypeMaps, type TypeMaps } from './peopleTypes';
import { detectMergeFields, toErrorMessage } from '../lib/utils';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

/** Storage bucket that holds uploaded template source files (stays PRIVATE). */
export const TEMPLATE_FILE_BUCKET = 'templates pdf';

/** Allowed document-template upload extensions. */
const ALLOWED_EXTS = ['docx', 'doc', 'pdf', 'html', 'htm'];

/** Maximum accepted template file size (10 MB). */
const MAX_FILE_SIZE = 10 * 1024 * 1024;

/** Validate a template file extension/size before upload. Throws on failure. */
function validateTemplateFile(file: File): void {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_EXTS.includes(ext)) {
    throw new Error(
      `Unsupported file type ".${ext}". Please upload a .docx, .doc, .pdf, .html or .htm file.`,
    );
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new Error('Template file must be 10 MB or smaller.');
  }
}

/** Sanitize the uploaded template filename (keep extension). */
function sanitizeFileName(name: string): string {
  return name
    .replace(/[/\\]/g, '_')
    .replace(/\.\./g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
}

function generateUniqueId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  }
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export interface TemplateInput {
  name: string;
  kind: TemplateKind;
  body: string;
  letterhead: string | null;
  /** optional original uploaded document file (Supabase Storage path) */
  originalFilePath?: string | null;
  /** optional original uploaded document filename */
  originalFilename?: string | null;
  /** optional original uploaded document MIME/ext */
  originalMimeType?: string | null;
  /**
   * optional visual layout from the Template Editor. When omitted the existing
   * `editor_layout` column (if any) is left untouched, so the classic text
   * editor never clobbers a visual layout.
   */
  layout?: TemplateEditorLayout | null;
}

function rowToTemplate(row: any, maps: TypeMaps): Template {
  let layout: TemplateEditorLayout | null = null;
  const raw = row.editor_layout;
  if (raw != null) {
    if (typeof raw === 'string') {
      try {
        layout = JSON.parse(raw);
      } catch {
        layout = null;
      }
    } else {
      layout = raw as TemplateEditorLayout;
    }
  }
  return {
    id: row.id,
    name: row.name,
    kind: (maps.kindById[row.type_id] as TemplateKind) ?? 'employee',
    body: row.body ?? '',
    letterhead: row.storage_path ?? null,
    originalFilePath: row.original_file_path ?? null,
    originalFilename: row.original_filename ?? null,
    originalMimeType: row.original_mime_type ?? null,
    layout,
  };
}

export async function listTemplates(): Promise<Template[]> {
  console.log('Loading templates from Supabase...');

  const { data, error } = await supabase
    .from('templates')
    .select('*')
    .order('name');

  if (error) {
    console.error('Supabase template error:', error);
    throw error;
  }

  const maps = await getTypeMaps();
  const result = (data ?? []).map((row: any) => rowToTemplate(row, maps));

  console.log('Templates from Supabase:', result);
  return result;
}

export async function getTemplate(id: string): Promise<Template | null> {
  const { data, error } = await supabase
    .from('templates')
    .select('*')
    .eq('id', id)
    .single();

  if (error) {
    console.error('Supabase getTemplate error:', error);
    throw error;
  }

  if (!data) return null;

  const maps = await getTypeMaps();
  return rowToTemplate(data, maps);
}

export async function saveTemplate(
  id: string | null,
  input: TemplateInput,
): Promise<Template> {
  console.log('Creating/updating template:', input);

  const maps = await getTypeMaps();
  const type_id = maps.idByKind[input.kind];

  if (!type_id) {
    const msg = `Unknown template kind: ${input.kind}`;
    console.error(msg);
    throw new Error(msg);
  }

  const payload = {
    name: input.name,
    type_id,
    body: input.body,
    storage_path: input.letterhead,
    ...(input.originalFilePath !== undefined
      ? { original_file_path: input.originalFilePath }
      : {}),
    ...(input.originalFilename !== undefined
      ? { original_filename: input.originalFilename }
      : {}),
    ...(input.originalMimeType !== undefined
      ? { original_mime_type: input.originalMimeType }
      : {}),
    ...(input.layout !== undefined
      ? { editor_layout: input.layout }
      : {}),
  };

  if (id) {
    const { data, error } = await supabase
      .from('templates')
      .update(payload)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Supabase template error:', error);
      throw error;
    }

    return rowToTemplate(data, maps);
  }

  const { data, error } = await supabase
    .from('templates')
    .insert(payload)
    .select()
    .single();

  if (error) {
    console.error('Supabase template error:', error);
    throw error;
  }

  return rowToTemplate(data, maps);
}

export async function deleteTemplate(id: string): Promise<void> {
  console.log('Deleting template:', id);

  // Fetch the template to get the storage_path before deleting the row.
  const { data: row } = await supabase
    .from('templates')
    .select('storage_path')
    .eq('id', id)
    .single();

  const { error } = await supabase.from('templates').delete().eq('id', id);

  if (error) {
    console.error('Supabase template error:', error);
    throw error;
  }

  // Remove the stored file from Storage (best-effort, don't block on failure).
  if (row?.storage_path) {
    await supabase.storage.from(TEMPLATE_FILE_BUCKET).remove([row.storage_path]);
  }
}

/* Keep your existing extractTemplateText function below this point */
export async function extractTemplateText(file: File): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

  if (ext === 'docx') {
    const buf = await file.arrayBuffer();
    const r = await mammoth.extractRawText({ arrayBuffer: buf });
    return r.value;
  }

  if (ext === 'pdf') {
    const pdf = await pdfjsLib.getDocument({
      data: await file.arrayBuffer(),
    }).promise;

    let text = '';

    for (let i = 1; i <= pdf.numPages; i++) {
      const tc = await (await pdf.getPage(i)).getTextContent();

      let lastY: number | null = null;
      let line = '';
      const lines: string[] = [];

      tc.items.forEach((it: any) => {
        const y = Math.round(it.transform[5]);

        if (lastY !== null && Math.abs(y - lastY) > 2) {
          lines.push(line.trimEnd());
          line = '';
        }

        line += it.str + (it.str.endsWith(' ') ? '' : ' ');
        lastY = y;
      });

      lines.push(line.trimEnd());
      text += lines.join('\n') + '\n\n';
    }

    return text.trim();
  }

  if (ext === 'txt' || ext === 'md' || ext === 'html' || ext === 'htm') {
    return (await file.text()).trim();
  }

  if (ext === 'doc') {
    throw new Error('legacy-doc');
  }

  throw new Error('unsupported');
}

export interface TemplateUploadResult {
  template: Template;
  mergeFields: string[];
}

/**
 * Upload an existing document template file and create a Template record from it.
 *
 * Stores the original file bytes in the private "templates pdf" Storage bucket,
 * extracts the body text (when possible) to detect merge fields automatically,
 * and inserts a row into the existing templates table. Creates the template via
 * the same saveTemplate path used by "+ New template" so the new record is fully
 * consistent with manually-created templates.
 */
export async function uploadTemplateFile(
  file: File,
  name: string,
  kind: TemplateKind,
): Promise<TemplateUploadResult> {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('Template name is required.');
  }

  validateTemplateFile(file);

  // Extract the body text so merge fields can be detected. Legacy .doc and
  // image-only PDFs may not yield text — that is fine, the file is still stored.
  let body = '';
  try {
    body = await extractTemplateText(file);
  } catch (err) {
    if ((err as Error).message === 'legacy-doc') {
      body = '';
    } else {
      throw err;
    }
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const unique = generateUniqueId();
  const safeName = sanitizeFileName(file.name);
  // Path: {unique}/{safeName} — id-scoped folder with original filename.
  const storagePath = `${unique}/${safeName}`;

  // 1. Upload the original file to Storage FIRST.
  const { error: uploadError } = await supabase.storage
    .from(TEMPLATE_FILE_BUCKET)
    .upload(storagePath, file, { contentType: file.type || 'application/octet-stream', upsert: false });

  if (uploadError) {
    throw new Error(`Upload failed: ${toErrorMessage(uploadError)}`);
  }

  // 2. Persist the template row. Roll back the Storage object on failure.
  try {
    const template = await saveTemplate(null, {
      name: trimmedName,
      kind,
      body,
      letterhead: storagePath,
      originalFilePath: storagePath,
      originalFilename: file.name,
      originalMimeType: ext,
    });

    const mergeFields = detectMergeFields(body);

    return { template, mergeFields };
  } catch (err) {
    await supabase.storage.from(TEMPLATE_FILE_BUCKET).remove([storagePath]);
    throw err;
  }
}
