import * as pdfjsLib from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.js?worker';
import { downloadTemplateSource, getTemplate } from '../services/templates';

export interface RenderedPdfPage {
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Render every page of a PDF Blob into crisp JPEG data URLs preserving exact
 * logos, headers, footers, fonts, colors, and layout.
 */
export async function renderPdfBlobToImages(
  blob: Blob,
  scale = 2,
): Promise<RenderedPdfPage[]> {
  const buf = await blob.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({
    data: buf,
    worker: pdfjsLib.PDFWorker.fromPort({ port: new PdfWorker() }),
  }).promise;

  try {
    const pages: RenderedPdfPage[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      // White backdrop prevents transparent PDFs turning black in JPEG.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      pages.push({
        dataUrl: canvas.toDataURL('image/jpeg', 0.92),
        width: canvas.width,
        height: canvas.height,
      });
    }
    return pages;
  } finally {
    await pdf.destroy();
  }
}

/**
 * Load and render the original uploaded PDF attached to a template (if any).
 * Returns null for text-only templates or when the file cannot be loaded.
 */
export async function loadTemplatePdfImages(
  templateId: string | null | undefined,
  scale = 2,
): Promise<RenderedPdfPage[] | null> {
  if (!templateId) return null;
  try {
    const tpl = await getTemplate(templateId);
    if (
      !tpl?.originalFilePath ||
      tpl.originalMimeType?.toLowerCase() !== 'pdf'
    ) {
      return null;
    }
    const blob = await downloadTemplateSource(tpl.originalFilePath);
    const pages = await renderPdfBlobToImages(blob, scale);
    return pages.length > 0 ? pages : null;
  } catch (err) {
    console.warn('[pdfPages] Could not render original template PDF:', err);
    return null;
  }
}

/**
 * Render an already-known template PDF storage path (used in NewEnvelope preview).
 */
export async function loadPdfImagesFromPath(
  filePath: string | null | undefined,
  mimeType: string | null | undefined,
  scale = 1.6,
): Promise<RenderedPdfPage[] | null> {
  if (!filePath || mimeType?.toLowerCase() !== 'pdf') return null;
  try {
    const blob = await downloadTemplateSource(filePath);
    const pages = await renderPdfBlobToImages(blob, scale);
    return pages.length > 0 ? pages : null;
  } catch (err) {
    console.warn('[pdfPages] Could not render PDF path:', err);
    return null;
  }
}
