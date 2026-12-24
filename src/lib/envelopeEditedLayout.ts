import html2canvas from 'html2canvas';
import { supabase } from '../lib/supabaseClient';
import { TEMPLATE_FILE_BUCKET } from '../services/templates';
import { getElementHtml } from './richText';
import type { TemplateEditorLayout } from '../types/template-editor';
import type { RenderedPdfPage } from './pdfPages';

export const EDITED_LAYOUT_FIELD = '__edited_layout_path';

const PAGE_W = 794;
const PAGE_H = 1123;
const PAGE_GAP = 24;

function uniqueKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 14);
  }
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/**
 * Upload an envelope's customized editor layout JSON into the existing
 * "templates pdf" Storage bucket (no SQL changes needed).
 */
export async function uploadEditedEnvelopeLayout(
  layout: TemplateEditorLayout,
): Promise<string> {
  const path = `envelope-edited/${uniqueKey()}.json`;
  const blob = new Blob([JSON.stringify(layout)], { type: 'application/json' });
  const { error } = await supabase.storage
    .from(TEMPLATE_FILE_BUCKET)
    .upload(path, blob, { contentType: 'application/json', upsert: false });
  if (error) {
    throw new Error(`Could not save edited document: ${error.message}`);
  }
  return path;
}

export async function removeEditedEnvelopeLayout(path: string): Promise<void> {
  await supabase.storage.from(TEMPLATE_FILE_BUCKET).remove([path]);
}

export async function loadEditedEnvelopeLayout(
  path: string | null | undefined,
): Promise<TemplateEditorLayout | null> {
  if (!path) return null;
  try {
    const { data, error } = await supabase.storage
      .from(TEMPLATE_FILE_BUCKET)
      .download(path);
    if (error || !data) return null;
    const text = await data.text();
    const parsed = JSON.parse(text) as TemplateEditorLayout;
    if (!parsed || !Array.isArray(parsed.elements)) return null;
    return parsed;
  } catch (err) {
    console.warn('[envelopeEditedLayout] Failed to load layout:', err);
    return null;
  }
}

/**
 * Render an edited TemplateEditorLayout into crisp per-page JPEG images using
 * html2canvas (for embedding inside the final signed PDF / completion email).
 */
export async function renderEditedLayoutToImages(
  layout: TemplateEditorLayout,
  scale = 1.6,
): Promise<RenderedPdfPage[]> {
  const totalH = Math.max(PAGE_H, layout.pageHeight || PAGE_H);
  const pageCount = Math.max(1, Math.round((totalH + PAGE_GAP) / (PAGE_H + PAGE_GAP)));

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = `${PAGE_W}px`;
  host.style.height = `${totalH}px`;
  host.style.background = '#ffffff';
  host.style.pointerEvents = 'none';

  // Render elements in exact stacking order (page backgrounds first).
  const ordered = layout.elements.slice().sort((a, b) => {
    const aBg = a.pageBackground ? 0 : 1;
    const bBg = b.pageBackground ? 0 : 1;
    return aBg - bBg;
  });

  for (const el of ordered) {
    const box = document.createElement('div');
    box.style.position = 'absolute';
    box.style.left = `${el.x}px`;
    box.style.top = `${el.y}px`;
    box.style.width = `${el.width}px`;
    box.style.height = `${el.height}px`;
    box.style.boxSizing = 'border-box';

    if (el.type === 'image' && el.src) {
      const img = document.createElement('img');
      img.src = el.src;
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'contain';
      img.style.display = 'block';
      box.appendChild(img);
    } else if (el.type === 'text' || el.type === 'heading' || el.type === 'paragraph') {
      box.style.fontFamily = el.fontFamily ? `'${el.fontFamily}', Arial, sans-serif` : 'Arial, sans-serif';
      box.style.fontSize = el.fontSize ? `${el.fontSize}px` : '13px';
      box.style.fontWeight = el.bold ? '700' : '400';
      box.style.fontStyle = el.italic ? 'italic' : 'normal';
      box.style.textDecoration = el.underline ? 'underline' : 'none';
      box.style.textAlign = el.align ?? 'left';
      box.style.lineHeight = String(el.lineHeight ?? (el.type === 'paragraph' ? 1.6 : 1.35));
      box.style.whiteSpace = 'pre-wrap';
      box.style.wordBreak = 'break-word';
      box.style.color = '#181b21';
      box.style.overflow = 'visible';
      box.innerHTML = getElementHtml(el);
    } else if (el.type === 'divider') {
      box.style.background = '#181b21';
      box.style.height = `${Math.max(2, el.height)}px`;
    } else if (el.type === 'table' && el.cells) {
      const cols = el.cols ?? el.cells[0]?.length ?? 1;
      const tbl = document.createElement('div');
      tbl.style.display = 'grid';
      tbl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
      tbl.style.width = '100%';
      tbl.style.height = '100%';
      tbl.style.border = '1px solid #c5c6c0';
      tbl.style.background = '#fff';
      el.cells.forEach((row) =>
        row.forEach((cell) => {
          const td = document.createElement('div');
          td.style.border = '0.5px solid #d8d9d3';
          td.style.padding = '5px 7px';
          td.style.fontSize = '12px';
          td.textContent = cell;
          tbl.appendChild(td);
        }),
      );
      box.appendChild(tbl);
    } else if (el.type === 'merge') {
      box.style.fontFamily = el.fontFamily ?? 'monospace';
      box.style.fontSize = el.fontSize ? `${el.fontSize}px` : '13px';
      box.textContent = `{{${el.mergeField || ''}}}`;
    } else {
      continue;
    }

    host.appendChild(box);
  }

  document.body.appendChild(host);

  try {
    // Wait briefly for embedded data-URI images to decode.
    const imgs = Array.from(host.querySelectorAll('img'));
    await Promise.all(
      imgs.map(
        (img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((res) => {
                img.onload = () => res();
                img.onerror = () => res();
              }),
      ),
    );

    const pages: RenderedPdfPage[] = [];
    for (let i = 0; i < pageCount; i++) {
      const yOffset = i * (PAGE_H + PAGE_GAP);
      const canvas = await html2canvas(host, {
        scale,
        useCORS: true,
        backgroundColor: '#ffffff',
        x: 0,
        y: yOffset,
        width: PAGE_W,
        height: PAGE_H,
        windowWidth: PAGE_W,
        windowHeight: totalH,
        logging: false,
      });
      pages.push({
        dataUrl: canvas.toDataURL('image/jpeg', 0.92),
        width: canvas.width,
        height: canvas.height,
      });
    }
    return pages;
  } finally {
    document.body.removeChild(host);
  }
}
