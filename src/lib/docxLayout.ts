import mammoth from 'mammoth/mammoth.browser';
import { downloadTemplateSource } from '../services/templates';
import { sanitizeRichHtml } from './richText';
import { uid } from './utils';
import type { EditorElement } from '../types/template-editor';

export interface EditableDocLayout {
  elements: EditorElement[];
  pageHeight: number;
}

const PAGE_GAP = 24;
const MARGIN_X = 56;
const MARGIN_TOP = 54;
const MARGIN_BOTTOM = 54;

function estimateTextHeight(text: string, width: number, fontSize: number, lineHeight: number): number {
  const approxCharsPerLine = Math.max(20, Math.floor(width / (fontSize * 0.56)));
  const lines = text.split('\n').reduce((sum, line) => {
    const trimmed = line.length;
    return sum + Math.max(1, Math.ceil(trimmed / approxCharsPerLine));
  }, 0);
  return Math.max(24, Math.ceil(lines * fontSize * lineHeight + 6));
}

/**
 * Convert an uploaded .docx template into editable Template Editor elements
 * across as many A4 pages as needed — preserving headings, bold/italic/underline,
 * lists, tables, and embedded images/logos.
 */
export async function extractEditableElementsFromDocx(
  filePath: string,
  pageW = 794,
  pageH = 1123,
  onProgress?: (msg: string) => void,
): Promise<EditableDocLayout> {
  onProgress?.('Downloading Word document…');
  const blob = await downloadTemplateSource(filePath);
  const arrayBuffer = await blob.arrayBuffer();

  onProgress?.('Converting Word document layout…');
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${result.value}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) {
    return { elements: [], pageHeight: pageH };
  }

  const contentW = pageW - MARGIN_X * 2;
  const elements: EditorElement[] = [];
  let pageIndex = 0;
  let cursorY = MARGIN_TOP;

  const pageTopFor = (idx: number) => idx * (pageH + PAGE_GAP);
  const pageLimitFor = (idx: number) => pageTopFor(idx) + pageH - MARGIN_BOTTOM;

  const ensureSpace = (needed: number) => {
    if (cursorY + needed > pageLimitFor(pageIndex) && cursorY > pageTopFor(pageIndex) + MARGIN_TOP + 10) {
      pageIndex += 1;
      cursorY = pageTopFor(pageIndex) + MARGIN_TOP;
    }
  };

  const pushTextBlock = (
    text: string,
    rawHtml: string,
    opts: { isHeading: boolean; fontSize: number; bold?: boolean; lineHeight?: number; gapAfter?: number },
  ) => {
    const cleanText = text.replace(/\u00a0/g, ' ').trim();
    if (!cleanText) return;
    const lh = opts.lineHeight ?? (opts.isHeading ? 1.25 : 1.45);
    const estH = estimateTextHeight(cleanText, contentW, opts.fontSize, lh);

    // If a single block is taller than a whole page, split by line into page-sized chunks.
    const maxBlockH = pageH - MARGIN_TOP - MARGIN_BOTTOM - 16;
    if (estH > maxBlockH && !opts.isHeading) {
      const lines = cleanText.split('\n');
      let chunk: string[] = [];
      for (const line of lines) {
        const candidate = [...chunk, line].join('\n');
        if (chunk.length > 0 && estimateTextHeight(candidate, contentW, opts.fontSize, lh) > maxBlockH) {
          const chunkText = chunk.join('\n');
          const h = estimateTextHeight(chunkText, contentW, opts.fontSize, lh);
          ensureSpace(h);
          elements.push({
            id: uid('el'),
            type: 'paragraph',
            x: MARGIN_X,
            y: Math.round(cursorY),
            width: contentW,
            height: h,
            text: chunkText,
            fontSize: opts.fontSize,
            bold: false,
            italic: false,
            underline: false,
            align: 'left',
            fontFamily: 'Arial',
            lineHeight: lh,
          });
          cursorY += h + (opts.gapAfter ?? 10);
          chunk = [line];
        } else {
          chunk.push(line);
        }
      }
      if (chunk.length > 0) {
        const chunkText = chunk.join('\n');
        const h = estimateTextHeight(chunkText, contentW, opts.fontSize, lh);
        ensureSpace(h);
        elements.push({
          id: uid('el'),
          type: 'paragraph',
          x: MARGIN_X,
          y: Math.round(cursorY),
          width: contentW,
          height: h,
          text: chunkText,
          fontSize: opts.fontSize,
          bold: false,
          italic: false,
          underline: false,
          align: 'left',
          fontFamily: 'Arial',
          lineHeight: lh,
        });
        cursorY += h + (opts.gapAfter ?? 10);
      }
      return;
    }

    ensureSpace(estH);
    const cleanHtml = sanitizeRichHtml(rawHtml);
    elements.push({
      id: uid('el'),
      type: opts.isHeading ? 'heading' : 'paragraph',
      x: MARGIN_X,
      y: Math.round(cursorY),
      width: contentW,
      height: estH,
      text: cleanText,
      richHtml: cleanHtml || undefined,
      fontSize: opts.fontSize,
      bold: opts.bold ?? opts.isHeading,
      italic: false,
      underline: false,
      align: 'left',
      fontFamily: 'Arial',
      lineHeight: lh,
    });
    cursorY += estH + (opts.gapAfter ?? (opts.isHeading ? 8 : 10));
  };

  const pushImage = (src: string) => {
    if (!src || !src.startsWith('data:image/')) return;
    const imgW = Math.min(260, contentW);
    const imgH = 72;
    ensureSpace(imgH);
    elements.push({
      id: uid('el'),
      type: 'image',
      x: MARGIN_X,
      y: Math.round(cursorY),
      width: imgW,
      height: imgH,
      src,
    });
    cursorY += imgH + 12;
  };

  const processNode = (node: Element) => {
    const tag = node.tagName.toLowerCase();

    if (tag === 'img') {
      pushImage(node.getAttribute('src') ?? '');
      return;
    }

    if (tag === 'table') {
      const trs = Array.from(node.querySelectorAll('tr'));
      if (trs.length === 0) return;
      const cells: string[][] = trs.map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((td) => (td.textContent ?? '').trim()),
      );
      const cols = Math.max(1, ...cells.map((r) => r.length));
      const normCells = cells.map((r) =>
        Array.from({ length: cols }, (_, ci) => r[ci] ?? ''),
      );
      const rows = normCells.length;
      const tableH = Math.max(44, Math.min(pageH - MARGIN_TOP - MARGIN_BOTTOM - 20, rows * 32));
      ensureSpace(tableH);
      elements.push({
        id: uid('el'),
        type: 'table',
        x: MARGIN_X,
        y: Math.round(cursorY),
        width: contentW,
        height: tableH,
        rows,
        cols,
        cells: normCells,
      });
      cursorY += tableH + 14;
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(node.querySelectorAll(':scope > li'));
      items.forEach((li, idx) => {
        const prefix = tag === 'ol' ? `${idx + 1}. ` : '• ';
        pushTextBlock(
          `${prefix}${li.textContent ?? ''}`,
          `${prefix}${li.innerHTML}`,
          { isHeading: false, fontSize: 13, lineHeight: 1.4, gapAfter: 4 },
        );
      });
      cursorY += 6;
      return;
    }

    if (/^h[1-6]$/.test(tag)) {
      const lvl = Number(tag[1]);
      const fs = lvl === 1 ? 22 : lvl === 2 ? 18 : lvl === 3 ? 16 : 14;
      // Preserve embedded images inside headings if any.
      node.querySelectorAll('img').forEach((img) => pushImage(img.getAttribute('src') ?? ''));
      pushTextBlock(node.textContent ?? '', node.innerHTML, {
        isHeading: true,
        fontSize: fs,
        bold: true,
      });
      return;
    }

    if (tag === 'p') {
      const imgs = Array.from(node.querySelectorAll('img'));
      if (imgs.length > 0) {
        imgs.forEach((img) => pushImage(img.getAttribute('src') ?? ''));
      }
      pushTextBlock(node.textContent ?? '', node.innerHTML, {
        isHeading: false,
        fontSize: 13,
      });
      return;
    }

    // Recurse for wrappers like div/section.
    const children = Array.from(node.children);
    if (children.length > 0) {
      children.forEach(processNode);
    } else if ((node.textContent ?? '').trim()) {
      pushTextBlock(node.textContent ?? '', node.innerHTML, {
        isHeading: false,
        fontSize: 13,
      });
    }
  };

  Array.from(root.children).forEach(processNode);

  // If mammoth produced only bare text with no block wrappers.
  if (elements.length === 0 && (root.textContent ?? '').trim()) {
    pushTextBlock(root.textContent ?? '', root.innerHTML, {
      isHeading: false,
      fontSize: 13,
    });
  }

  const totalPages = Math.max(1, pageIndex + 1);
  return {
    elements,
    pageHeight: totalPages * pageH + (totalPages - 1) * PAGE_GAP,
  };
}

/**
 * Split plain text / HTML template bodies cleanly across one or more A4 pages
 * so multi-page text templates remain editable and never clip.
 */
export function buildMultiPageTextLayout(
  body: string,
  pageW = 794,
  pageH = 1123,
): EditableDocLayout {
  const clean = body.trim();
  if (!clean) return { elements: [], pageHeight: pageH };

  const contentW = pageW - MARGIN_X * 2;
  const maxBlockH = pageH - MARGIN_TOP - MARGIN_BOTTOM - 16;
  const fontSize = 13;
  const lineHeight = 1.45;
  const lines = clean.split('\n');

  const elements: EditorElement[] = [];
  let pageIndex = 0;
  let chunk: string[] = [];

  const flush = () => {
    if (chunk.length === 0) return;
    const text = chunk.join('\n');
    const h = Math.min(maxBlockH, estimateTextHeight(text, contentW, fontSize, lineHeight));
    elements.push({
      id: uid('el'),
      type: 'paragraph',
      x: MARGIN_X,
      y: pageIndex * (pageH + PAGE_GAP) + MARGIN_TOP,
      width: contentW,
      height: h,
      text,
      fontSize,
      bold: false,
      italic: false,
      underline: false,
      align: 'left',
      fontFamily: 'Arial',
      lineHeight,
    });
    pageIndex += 1;
    chunk = [];
  };

  for (const line of lines) {
    const candidate = [...chunk, line].join('\n');
    if (chunk.length > 0 && estimateTextHeight(candidate, contentW, fontSize, lineHeight) > maxBlockH) {
      flush();
    }
    chunk.push(line);
  }
  flush();

  const totalPages = Math.max(1, elements.length);
  return {
    elements,
    pageHeight: totalPages * pageH + (totalPages - 1) * PAGE_GAP,
  };
}
