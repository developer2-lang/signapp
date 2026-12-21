import { supabase } from '../lib/supabaseClient';
import mammoth from 'mammoth/mammoth.browser';
import * as pdfjsLib from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.js?worker';

import type { Template, TemplateKind } from '../types/template';
import type { TemplateEditorLayout } from '../types/template-editor';
import { detectMergeFields, toErrorMessage } from '../lib/utils';

/** Storage bucket that holds uploaded template source files (stays PRIVATE). */
export const TEMPLATE_FILE_BUCKET = 'templates pdf';

/** Allowed document-template upload extensions. */
const ALLOWED_EXTS = ['docx', 'doc', 'pdf', 'txt', 'md', 'html', 'htm'];

/** Maximum accepted template file size (10 MB). */
const MAX_FILE_SIZE = 10 * 1024 * 1024;

/** Validate a template file extension/size before upload. Throws on failure. */
export function validateTemplateFile(file: File): void {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_EXTS.includes(ext)) {
    throw new Error(
      `Unsupported file type ".${ext}". Please upload a .docx, .doc, .pdf, .txt, .md, .html or .htm file.`,
    );
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new Error('Template file must be 10 MB or smaller.');
  }
}

function getMimeType(file: File, ext: string): string {
  if (file.type) return file.type;
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'txt':
    case 'md':
      return 'text/plain';
    case 'html':
    case 'htm':
      return 'text/html';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'doc':
      return 'application/msword';
    default:
      return 'application/octet-stream';
  }
}

interface UploadedTemplateFile {
  storagePath: string;
  fileName: string;
  ext: string;
  fileSize: number;
}

/** Upload a template source file into the private "templates pdf" bucket. */
async function uploadFileToTemplateBucket(file: File): Promise<UploadedTemplateFile> {
  validateTemplateFile(file);

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const unique = generateUniqueId();
  const safeName = sanitizeFileName(file.name);
  // Path: {unique}/{safeName} — id-scoped folder with original filename.
  const storagePath = `${unique}/${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(TEMPLATE_FILE_BUCKET)
    .upload(storagePath, file, {
      contentType: getMimeType(file, ext),
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Upload failed: ${toErrorMessage(uploadError)}`);
  }

  return {
    storagePath,
    fileName: file.name,
    ext,
    fileSize: file.size,
  };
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
  /** optional original uploaded document size */
  fileSize?: number | null;
  /**
   * optional visual layout from the Template Editor. When omitted the existing
   * `editor_layout` column (if any) is left untouched, so the classic text
   * editor never clobbers a visual layout.
   */
  layout?: TemplateEditorLayout | null;
}

function rowToTemplate(row: any): Template {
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
    name: row.template_name,
    kind: String(row.template_type ?? '').trim().toLowerCase() === 'vendor' ? 'vendor' : 'employee',
    body: row.body ?? '',
    letterhead: row.letterhead ?? null,
    originalFilePath: row.file_path ?? null,
    originalFilename: row.file_name ?? null,
    originalMimeType: row.file_extension ?? null,
    fileSize: row.file_size ?? null,
    layout,
  };
}

export async function listTemplates(): Promise<Template[]> {
  const { data, error } = await supabase
    .from('sign_app_templates')
    .select('*')
    .order('template_name');

  if (error) {
    console.error('Supabase template error:', error);
    throw error;
  }

  return (data ?? []).map((row: any) => rowToTemplate(row));
}

export async function getTemplate(id: string): Promise<Template | null> {
  const { data, error } = await supabase
    .from('sign_app_templates')
    .select('*')
    .eq('id', id)
    .single();

  if (error) {
    console.error('Supabase getTemplate error:', error);
    throw error;
  }

  if (!data) return null;

  return rowToTemplate(data);
}

export async function downloadTemplateSource(path: string): Promise<Blob> {
  const { data, error } = await supabase.storage
    .from(TEMPLATE_FILE_BUCKET)
    .download(path);

  if (error) {
    throw new Error(`Could not load original template file: ${toErrorMessage(error)}`);
  }

  return data;
}

export async function saveTemplate(
  id: string | null,
  input: TemplateInput,
): Promise<Template> {
  const payload = {
    template_name: input.name,
    template_type: input.kind === 'vendor' ? 'Vendor' : 'Employee',
    body: input.body,
    letterhead: input.letterhead,
    merge_fields: detectMergeFields(input.body),
    ...(input.originalFilePath !== undefined
      ? { file_path: input.originalFilePath }
      : {}),
    ...(input.originalFilename !== undefined
      ? { file_name: input.originalFilename }
      : {}),
    ...(input.originalMimeType !== undefined
      ? { file_extension: input.originalMimeType }
      : {}),
    ...(input.fileSize !== undefined
      ? { file_size: input.fileSize }
      : {}),
    ...(input.layout !== undefined
      ? { editor_layout: input.layout }
      : {}),
  };

  if (id) {
    const { data, error } = await supabase
      .from('sign_app_templates')
      .update(payload)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Supabase template error:', error);
      throw error;
    }

    return rowToTemplate(data);
  }

  const { data, error } = await supabase
    .from('sign_app_templates')
    .insert(payload)
    .select()
    .single();

  if (error) {
    console.error('Supabase template error:', error);
    throw error;
  }

  return rowToTemplate(data);
}

/**
 * Save a template record and, when a source file is provided, upload that file
 * to the "templates pdf" Storage bucket and store its metadata on the template
 * row. Rolls back the newly uploaded Storage object if the DB write fails.
 */
export async function saveTemplateWithFile(
  id: string | null,
  input: TemplateInput,
  file: File | null | undefined,
): Promise<Template> {
  if (!file) {
    return saveTemplate(id, input);
  }

  let oldFilePath: string | null = null;
  if (id) {
    const { data: existing } = await supabase
      .from('sign_app_templates')
      .select('file_path')
      .eq('id', id)
      .maybeSingle();
    oldFilePath = existing?.file_path ?? null;
  }

  const uploaded = await uploadFileToTemplateBucket(file);

  try {
    const saved = await saveTemplate(id, {
      ...input,
      originalFilePath: uploaded.storagePath,
      originalFilename: uploaded.fileName,
      originalMimeType: uploaded.ext,
      fileSize: uploaded.fileSize,
    });

    if (oldFilePath && oldFilePath !== uploaded.storagePath) {
      const { error: removeError } = await supabase.storage
        .from(TEMPLATE_FILE_BUCKET)
        .remove([oldFilePath]);
      if (removeError) {
        console.error('Could not remove previous template source file:', removeError);
      }
    }

    return saved;
  } catch (err) {
    await supabase.storage.from(TEMPLATE_FILE_BUCKET).remove([uploaded.storagePath]);
    throw err;
  }
}

export async function deleteTemplate(id: string): Promise<void> {
  const { data: row, error: fetchError } = await supabase
    .from('sign_app_templates')
    .select('file_path')
    .eq('id', id)
    .single();

  if (fetchError) throw fetchError;

  const { error } = await supabase.from('sign_app_templates').delete().eq('id', id);

  if (error) {
    console.error('Supabase template error:', error);
    throw error;
  }

  if (row?.file_path) {
    const { error: storageError } = await supabase.storage
      .from(TEMPLATE_FILE_BUCKET)
      .remove([row.file_path]);
    if (storageError) {
      console.error('Could not remove template source file:', storageError);
    }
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
      worker: pdfjsLib.PDFWorker.fromPort({ port: new PdfWorker() }),
    }).promise;

    try {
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
    } finally {
      await pdf.destroy();
    }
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
 * and inserts a row into sign_app_templates. Creates the template via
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

  // 1. Upload the original file to Storage and persist the template row
  // (rolls back the Storage object if the DB insert fails).
  const template = await saveTemplateWithFile(
    null,
    {
      name: trimmedName,
      kind,
      body,
      letterhead: null,
    },
    file,
  );

  const mergeFields = detectMergeFields(body);

  return { template, mergeFields };
}
