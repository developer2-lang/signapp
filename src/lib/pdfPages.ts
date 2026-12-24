import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';
import { downloadTemplateSource, getTemplate } from '../services/templates';
import { uid } from './utils';
import type { EditorElement } from '../types/template-editor';

// Configure a single shared PDF.js worker URL once (avoids leaking workers or
// hanging message ports when switching between templates in dev/prod).
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    promise.then(
      (v) => {
        window.clearTimeout(timer);
        resolve(v);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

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
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;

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

interface RawSpan {
  text: string;
  x: number;
  y: number;
  w: number;
  fontSize: number;
  fontName: string;
  bold: boolean;
  italic: boolean;
  fontFamily: string;
}

function detectFontStyle(
  realName: string,
  fallbackFamily: string,
): { bold: boolean; italic: boolean; fontFamily: string } {
  const combined = `${realName} ${fallbackFamily}`.toLowerCase();
  const bold = /bold|black|heavy|semibold|demi|medi|\bb\b|-b$|_b$/.test(combined);
  const italic = /italic|oblique|-i$|_i$/.test(combined);
  let fontFamily = 'Arial';
  if (/times|georgia|serif|garamond|cambria/.test(combined) && !/sans/.test(combined)) {
    fontFamily = 'Times New Roman';
  } else if (/courier|mono|consolas/.test(combined)) {
    fontFamily = 'Courier New';
  }
  return { bold, italic, fontFamily };
}

/**
 * Convert an uploaded PDF into editable Template Editor elements:
 *  - Renders ONLY the non-text graphics layer (logo, yellow bar, lines,
 *    borders, images & footer graphics) as a crisp full-page background image.
 *  - Extracts every text line with exact (x, y) position, size, bold/italic
 *    weight and font family as real editable EditorElements on top.
 */
export interface EditablePdfLayout {
  elements: EditorElement[];
  pageHeight: number;
}

export async function extractEditableElementsFromPdf(
  filePath: string,
  pageW = 794,
  pageH = 1123,
  onProgress?: (msg: string) => void,
): Promise<EditablePdfLayout> {
  onProgress?.('Downloading PDF…');
  const blob = await downloadTemplateSource(filePath);
  const buf = await blob.arrayBuffer();
  const pdf = await withTimeout(
    pdfjsLib.getDocument({ data: buf }).promise,
    20000,
    'PDF load',
  );

  try {
    const elements: EditorElement[] = [];
    const pageGap = 24;

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      onProgress?.(
        pdf.numPages > 1
          ? `Loading page ${pageNumber} of ${pdf.numPages}…`
          : 'Loading PDF layout & editable text…',
      );
      const page = await pdf.getPage(pageNumber);
      const baseVp = page.getViewport({ scale: 1 });
      const scale = Math.min(pageW / baseVp.width, pageH / baseVp.height);
      const offsetX = (pageW - baseVp.width * scale) / 2;
      const offsetY = (pageH - baseVp.height * scale) / 2;
      const pageTop = (pageNumber - 1) * (pageH + pageGap);
      const renderScale = scale * 1.5;
      const renderVp = page.getViewport({ scale: renderScale });

      // Render page graphics with text drawing suppressed; text stays editable below.
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(pageW * 1.5);
      canvas.height = Math.round(pageH * 1.5);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas context unavailable');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const origFillText = ctx.fillText.bind(ctx);
      const origStrokeText = ctx.strokeText.bind(ctx);
      ctx.fillText = (() => {}) as typeof ctx.fillText;
      ctx.strokeText = (() => {}) as typeof ctx.strokeText;

      try {
        await withTimeout(
          page.render({
            canvasContext: ctx,
            viewport: renderVp,
            transform: [1, 0, 0, 1, offsetX * 1.5, offsetY * 1.5],
          }).promise,
          15000,
          `Page ${pageNumber} render`,
        );
      } catch (renderErr) {
        console.warn(`[pdfPages] Page ${pageNumber} background render skipped:`, renderErr);
      } finally {
        ctx.fillText = origFillText;
        ctx.strokeText = origStrokeText;
      }

      elements.push({
        id: uid('el'),
        type: 'image',
        x: 0,
        y: pageTop,
        width: pageW,
        height: pageH,
        src: canvas.toDataURL('image/jpeg', 0.88),
        pageBackground: true,
      });

      const tc = await page.getTextContent();
      const styles = (tc.styles ?? {}) as Record<string, { fontFamily?: string }>;
      const spans: RawSpan[] = [];

      for (const rawItem of tc.items as any[]) {
        const str = typeof rawItem.str === 'string' ? rawItem.str : '';
        if (!str || !str.trim()) continue;

        const t = rawItem.transform as number[];
        const pdfFontSize =
          Math.max(Math.hypot(t[0], t[1]), Math.hypot(t[2], t[3])) || rawItem.height || 11;
        const pdfX = t[4];
        const pdfY = t[5];
        const pdfW = rawItem.width || 0;

        let realFontName = '';
        try {
          const fontObj = page.commonObjs.get(rawItem.fontName) as { name?: string } | undefined;
          if (fontObj?.name) realFontName = fontObj.name;
        } catch {
          /* ignore unresolved font */
        }
        const style = detectFontStyle(realFontName, styles[rawItem.fontName]?.fontFamily ?? '');

        const x = pdfX * scale + offsetX;
        const fontSize = Math.max(8, Math.round(pdfFontSize * scale * 10) / 10);
        const y = pageTop + offsetY + (baseVp.height - pdfY) * scale - fontSize * 1.05;

        spans.push({
          text: str,
          x,
          y,
          w: pdfW * scale,
          fontSize,
          fontName: rawItem.fontName ?? '',
          bold: style.bold,
          italic: style.italic,
          fontFamily: style.fontFamily,
        });
      }

      spans.sort((a, b) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : a.x - b.x));
      const groups: RawSpan[][] = [];
      for (const sp of spans) {
        const lastGroup = groups[groups.length - 1];
        if (!lastGroup) {
          groups.push([sp]);
          continue;
        }
        const prev = lastGroup[lastGroup.length - 1];
        const sameRow =
          Math.abs(sp.y - prev.y) <= Math.max(prev.fontSize, sp.fontSize) * 0.45;
        const gap = sp.x - (prev.x + prev.w);
        const smallGap = gap < Math.max(prev.fontSize, sp.fontSize) * 3.5;

        if (sameRow && smallGap) lastGroup.push(sp);
        else groups.push([sp]);
      }

      elements.push(
        ...groups.map((group): EditorElement => {
          const first = group[0];
          let text = '';
          let prevRight = first.x;
          let maxFont = first.fontSize;
          let boldChars = 0;
          let totalChars = 0;
          let italicCount = 0;

          group.forEach((sp, i) => {
            if (
              i > 0 &&
              sp.x - prevRight > sp.fontSize * 0.18 &&
              !text.endsWith(' ') &&
              !sp.text.startsWith(' ')
            ) {
              text += ' ';
            }
            text += sp.text;
            prevRight = Math.max(prevRight, sp.x + sp.w);
            maxFont = Math.max(maxFont, sp.fontSize);
            const len = sp.text.trim().length;
            totalChars += len;
            if (sp.bold) boldChars += len;
            if (sp.italic) italicCount += len;
          });

          const cleanText = text.replace(/[ \t]+/g, ' ').trim();
          const isBold = totalChars > 0 && boldChars / totalChars >= 0.45;
          const isItalic = totalChars > 0 && italicCount / totalChars >= 0.5;
          const lineWidth = Math.min(
            pageW - Math.max(0, first.x) - 8,
            Math.max(80, Math.round(prevRight - first.x + 28)),
          );
          const lineHeight = Math.max(20, Math.round(maxFont * 1.48));

          return {
            id: uid('el'),
            type: maxFont >= 18 ? 'heading' : 'text',
            x: Math.max(0, Math.round(first.x)),
            y: Math.max(pageTop, Math.round(first.y)),
            width: Math.max(60, lineWidth),
            height: lineHeight,
            text: cleanText,
            fontSize: Math.round(maxFont),
            bold: isBold,
            italic: isItalic,
            underline: false,
            align: 'left',
            fontFamily: first.fontFamily,
            lineHeight: 1.25,
          };
        }),
      );
    }

    return {
      elements,
      pageHeight: pdf.numPages * pageH + (pdf.numPages - 1) * pageGap,
    };
  } finally {
    await pdf.destroy();
  }
}
