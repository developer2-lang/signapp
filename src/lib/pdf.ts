import { jsPDF } from 'jspdf';
import { getDB } from './store';
import { fmt } from '../lib/utils';
import { loadTemplatePdfImages, type RenderedPdfPage } from './pdfPages';
import {
  EDITED_LAYOUT_FIELD,
  loadEditedEnvelopeLayout,
  renderEditedLayoutToImages,
} from './envelopeEditedLayout';
import type { Envelope } from '../types/envelope';
import type { AppDB } from '../types/db';
import { pushToast } from './toast';

type CompanySettings = AppDB['settings'];

/**
 * Core PDF generation shared between browser download and email attachment.
 * Returns a jsPDF document containing the document body, signature slots,
 * and a certificate of completion page.
 */
function generatePDFDoc(e: Envelope, s: CompanySettings): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = 595;
  const M = 56;
  const CW = W - M * 2;
  let y = 64;

  const line = (txt: string, size?: number, style?: string, gap?: number) => {
    doc.setFont('helvetica', (style as any) || 'normal');
    doc.setFontSize(size || 10.5);
    const rows = doc.splitTextToSize(txt, CW);
    rows.forEach((r: string) => {
      if (y > 780) {
        doc.addPage();
        y = 64;
      }
      doc.text(r, M, y);
      y += (size || 10.5) * 1.45;
    });
    y += gap || 0;
  };

  // Letterhead
  if (e.letterhead) {
    try {
      const props = doc.getImageProperties(e.letterhead);
      const lhH = Math.min(120, (CW * props.height) / props.width);
      doc.addImage(e.letterhead, M, y - 28, CW, lhH, undefined, 'FAST');
      y += lhH - 14;
    } catch {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.text(s.company.toUpperCase(), M, y);
      y += 16;
    }
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110);
    doc.text(`ENVELOPE ${e.id.toUpperCase()}`, M, y);
    doc.setTextColor(0);
    y += 8;
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(s.company.toUpperCase(), M, y);
    y += 16;
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110);
    doc.text(`${s.address}  ·  ENVELOPE ${e.id.toUpperCase()}`, M, y);
    doc.setTextColor(0);
    y += 8;
  }
  doc.setLineWidth(1.4);
  doc.line(M, y, W - M, y);
  y += 24;

  // Body
  e.body.split('\n').forEach((p) => {
    if (p.trim() === '') y += 8;
    else line(p, 10.5, 'normal', 2);
  });
  y += 26;

  // Signatures + Certificate of Completion
  const sigY = y > 640 ? (doc.addPage(), 80) : y;
  appendSignaturesAndCertificate(doc, e, s, sigY, false);
  return doc;
}

/**
 * Shared helper that draws the signature slots + Certificate of Completion page.
 */
function appendSignaturesAndCertificate(
  doc: jsPDF,
  e: Envelope,
  s: CompanySettings,
  startSigY: number,
  drawHeading: boolean,
): void {
  const W = 595;
  const M = 56;
  const CW = W - M * 2;
  let sigY = startSigY;

  if (drawHeading) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('SIGNATURES', M, sigY);
    sigY += 8;
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(110);
    doc.text(`ENVELOPE ${e.id.toUpperCase()}`, M, sigY + 6);
    doc.setTextColor(0);
    sigY += 16;
    doc.setLineWidth(1.2);
    doc.line(M, sigY, W - M, sigY);
    sigY += 26;
  }

  const drawSig = (sig: Envelope['signature'], x: number, who: string, meta: string[]) => {
    let yy = sigY;
    if (sig) {
      if (sig.dataURL) {
        try {
          const p = doc.getImageProperties(sig.dataURL);
          let sw = 130;
          let sh = (sw * p.height) / p.width;
          if (sh > 46) {
            sh = 46;
            sw = (sh * p.width) / p.height;
          }
          doc.addImage(sig.dataURL, x, yy + (46 - sh), sw, sh, undefined, 'FAST');
        } catch {
          /* ignore */
        }
      } else {
        doc.setFont('times', 'italic');
        doc.setFontSize(22);
        doc.text(sig.text || '', x, yy + 38);
      }
    }
    yy += 52;
    doc.setLineWidth(0.8);
    doc.line(x, yy, x + 190, yy);
    yy += 13;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(who, x, yy);
    yy += 11;
    doc.setFont('courier', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(110);
    meta.forEach((m) => {
      doc.text(m, x, yy);
      yy += 9;
    });
    doc.setTextColor(0);
  };

  const recipients = e.recipients.length > 0
    ? e.recipients.slice().sort((a, b) => a.order - b.order)
    : [];
  const hasCounterRole = recipients.some((r) => r.role === 'countersigner');

  recipients.forEach((r, i) => {
    const x = M + (i % 2) * 250;
    const verb = r.role === 'countersigner' ? 'countersigned' : 'signed';
    drawSig(
      r.signature,
      x,
      r.name,
      r.signature
        ? [`Digitally ${verb} ${fmt(r.signature.at)}`, `sig-hash ${r.signature.hash.slice(0, 32)}`]
        : [r.role === 'countersigner' ? 'Countersignature pending' : 'Signature pending'],
    );
  });

  if (recipients.length === 0) {
    drawSig(
      e.signature,
      M,
      e.signerName,
      e.signature
        ? [`Digitally signed ${fmt(e.signature.at)}`, `sig-hash ${e.signature.hash.slice(0, 32)}`]
        : ['Signature pending'],
    );
  }
  if (!hasCounterRole) {
    drawSig(
      e.countersignature,
      M + 250,
      `${s.signerName} — ${s.signerTitle}`,
      e.countersignature
        ? [
            `Digitally countersigned ${fmt(e.countersignature.at)}`,
            `sig-hash ${e.countersignature.hash.slice(0, 32)}`,
          ]
        : ['Countersignature pending'],
    );
  }

  // Certificate of completion
  doc.addPage();
  let y = 64;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('CERTIFICATE OF COMPLETION', M, y);
  y += 14;
  doc.setFont('courier', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(110);
  doc.text('Electronic execution record · IT Act 2000 §10A · Indian Evidence Act §65B', M, y);
  doc.setTextColor(0);
  y += 8;
  doc.setLineWidth(1.4);
  doc.line(M, y, W - M, y);
  y += 24;

  const kv = (k: string, v: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(k, M, y);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    const rows = doc.splitTextToSize(v, CW - 130);
    doc.text(rows, M + 130, y);
    y += Math.max(13, rows.length * 10 + 4);
  };
  kv('Envelope ID', e.id);
  kv('Document', e.title);
  kv('Signing mode', e.signingMode === 'simultaneous' ? 'Simultaneous' : 'Sequential');
  if (e.recipients.length > 0) {
    e.recipients
      .slice()
      .sort((a, b) => a.order - b.order)
      .forEach((r) => {
        kv(
          `Recipient ${r.order} (${r.role === 'countersigner' ? 'countersigner' : 'signer'})`,
          `${r.name} <${r.email}>`,
        );
      });
  } else {
    kv('Signer', `${e.signerName} <${e.signerEmail}>`);
    kv('Countersignatory', `${s.signerName}, ${s.signerTitle}, ${s.company}`);
  }
  kv('Document SHA-256', e.docHash || '—');
  if (e.recipients.length > 0) {
    e.recipients.forEach((r) => {
      if (r.signature) kv(`${r.name} sig-hash`, r.signature.hash);
    });
  } else {
    if (e.signature) kv('Signer sig-hash', e.signature.hash);
    if (e.countersignature) kv('Countersign sig-hash', e.countersignature.hash);
  }
  y += 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Audit trail', M, y);
  y += 16;
  e.events.forEach((ev) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    if (y > 780) {
      doc.addPage();
      y = 64;
    }
    doc.text(`• ${fmt(ev.at)} — ${ev.label}`, M, y, { maxWidth: CW });
    y += 12;
    if (ev.hash) {
      doc.setFont('courier', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(110);
      doc.text(`  sha256 ${ev.hash}`, M, y);
      doc.setTextColor(0);
      y += 10;
    }
    if (ev.ua) {
      doc.setFont('courier', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(110);
      doc.text(`  device ${ev.ua.slice(0, 90)}`, M, y);
      doc.setTextColor(0);
      y += 12;
    }
  });
  y += 14;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(110);
  doc.text(
    doc.splitTextToSize(
      'This document was executed electronically via IUOVA Sign. The parties consented to electronic execution under Section 10A of the Information Technology Act, 2000. The SHA-256 fingerprints above allow independent verification that the document text has not been altered since execution.',
      CW,
    ),
    M,
    y,
  );
}

/**
 * Generate a jsPDF preserving every original PDF page (exact logo, header,
 * yellow bar, fonts, tables & footer), followed by a Signatures section and
 * the Certificate of Completion.
 */
function buildPDFWithOriginalPages(
  e: Envelope,
  s: CompanySettings,
  pages: RenderedPdfPage[],
): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = 595;
  const H = 842;

  pages.forEach((pg, idx) => {
    if (idx > 0) doc.addPage();
    // Fit original page cleanly inside A4 preserving aspect ratio.
    const ratio = pg.width / pg.height;
    let drawW = W;
    let drawH = drawW / ratio;
    if (drawH > H) {
      drawH = H;
      drawW = drawH * ratio;
    }
    const offsetX = (W - drawW) / 2;
    const offsetY = (H - drawH) / 2;
    doc.addImage(pg.dataUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
  });

  // Add a clean signatures page so original PDF footer/layout is never covered.
  doc.addPage();
  appendSignaturesAndCertificate(doc, e, s, 64, true);
  return doc;
}

async function resolveEnvelopePages(e: Envelope): Promise<RenderedPdfPage[] | null> {
  const editedPath = e.fields?.[EDITED_LAYOUT_FIELD];
  if (editedPath) {
    try {
      const layout = await loadEditedEnvelopeLayout(editedPath);
      if (layout && layout.elements.length > 0) {
        const rendered = await renderEditedLayoutToImages(layout, 1.8);
        if (rendered.length > 0) return rendered;
      }
    } catch (err) {
      console.warn('[pdf] Could not render edited layout, falling back to template PDF:', err);
    }
  }
  return loadTemplatePdfImages(e.templateId, 2);
}

/**
 * Generate and download the final signed PDF for a completed (or in-progress)
 * envelope. Uses the sender's edited Step 4 layout when present, otherwise
 * preserves the exact original PDF template (logo, header, footer).
 */
export async function downloadPDF(e: Envelope): Promise<void> {
  const s = getDB().settings;
  const pages = await resolveEnvelopePages(e);
  const doc =
    pages && pages.length > 0
      ? buildPDFWithOriginalPages(e, s, pages)
      : generatePDFDoc(e, s);
  doc.save(`${e.title.replace(/[^\w\- ]/g, '')}.pdf`);
  pushToast('PDF downloaded');
}

/**
 * Async version of getPDFBytes that embeds the sender's edited Step 4 layout
 * (or the exact original template PDF) into the final signed PDF attached to
 * completion emails.
 */
export async function getPDFBytesAsync(e: Envelope): Promise<Uint8Array> {
  const s = getDB().settings;
  const pages = await resolveEnvelopePages(e);
  const doc =
    pages && pages.length > 0
      ? buildPDFWithOriginalPages(e, s, pages)
      : generatePDFDoc(e, s);
  return new Uint8Array(doc.output('arraybuffer'));
}

/**
 * Generate the final signed PDF and return its raw bytes as a Uint8Array (sync
 * fallback for text-only templates).
 */
export function getPDFBytes(e: Envelope): Uint8Array {
  const s = getDB().settings;
  const doc = generatePDFDoc(e, s);
  return new Uint8Array(doc.output('arraybuffer'));
}
