import { useEffect, useRef, useState } from 'react';
import { useDb } from '../../lib/useDb';
import { esc, fmt } from '../../lib/utils';
import { loadTemplatePdfImages, type RenderedPdfPage } from '../../lib/pdfPages';
import {
  EDITED_LAYOUT_FIELD,
  loadEditedEnvelopeLayout,
} from '../../lib/envelopeEditedLayout';
import { Sheet } from '../templateEditor/Sheet';
import { PAGE_H, PAGE_W } from '../templateEditor/editorModel';
import type { Envelope } from '../../types/envelope';
import type { Signature } from '../../types/signature';
import type { TemplateEditorLayout } from '../../types/template-editor';

function SigSlot({
  sig,
  who,
  title,
}: {
  sig: Signature | null;
  who: string;
  title: string;
}) {
  return (
    <div className="sig-slot">
      <div className="line">
        {sig
          ? sig.mode === 'typed'
            ? <span className="typed">{esc(sig.text)}</span>
            : <img src={sig.dataURL} alt="signature" />
          : ''}
      </div>
      <div className="who">{who}</div>
      <div className="meta">
        {sig ? `${title} · ${fmt(sig.at)}` : `${title.replace('Digitally', '').trim()} pending`}
      </div>
      {sig ? <div className="meta">sig-hash {sig.hash.slice(0, 16)}…</div> : ''}
    </div>
  );
}

function ScaledEditedSheet({ layout }: { layout: TemplateEditorLayout }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.82);

  useEffect(() => {
    const update = () => {
      const w = wrapRef.current?.clientWidth ?? PAGE_W;
      setZoom(Math.min(1, Math.max(0.35, (w - 4) / PAGE_W)));
    };
    update();
    const ro = new ResizeObserver(update);
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  const h = layout.pageHeight || PAGE_H;

  return (
    <div ref={wrapRef} style={{ width: '100%', overflow: 'hidden' }}>
      <div style={{ width: PAGE_W * zoom, height: h * zoom, margin: '0 auto', position: 'relative' }}>
        <Sheet
          elements={layout.elements}
          pageHeight={h}
          selectedId={null}
          editingId={null}
          zoom={zoom}
          preview
          onSelect={() => {}}
          onMove={() => {}}
          onResize={() => {}}
          onEditStart={() => {}}
          onEditChange={() => {}}
          onEditEnd={() => {}}
          onCellChange={() => {}}
          onImageUpload={() => {}}
          onDropAdd={() => {}}
        />
      </div>
    </div>
  );
}

export function DocumentViewer({ env }: { env: Envelope }) {
  const db = useDb();
  const s = db.settings;
  const [editedLayout, setEditedLayout] = useState<TemplateEditorLayout | null>(null);
  const [pdfPages, setPdfPages] = useState<RenderedPdfPage[] | null>(null);

  const editedPath = env.fields?.[EDITED_LAYOUT_FIELD];

  useEffect(() => {
    let cancelled = false;
    setEditedLayout(null);
    setPdfPages(null);

    if (editedPath) {
      loadEditedEnvelopeLayout(editedPath)
        .then((layout) => {
          if (!cancelled && layout) {
            setEditedLayout(layout);
          } else if (!cancelled && env.templateId) {
            loadTemplatePdfImages(env.templateId, 1.8).then((pages) => {
              if (!cancelled && pages) setPdfPages(pages);
            });
          }
        })
        .catch(() => {
          /* fallback below */
        });
      return () => {
        cancelled = true;
      };
    }

    if (!env.templateId) return;
    loadTemplatePdfImages(env.templateId, 1.8)
      .then((pages) => {
        if (!cancelled && pages) setPdfPages(pages);
      })
      .catch(() => {
        /* fallback to text view */
      });
    return () => {
      cancelled = true;
    };
  }, [editedPath, env.templateId]);

  const recipients = env.recipients.length > 0
    ? env.recipients.slice().sort((a, b) => a.order - b.order)
    : [];
  const cs = env.countersignature;
  const sigBlock = (
    <div className="sig-block">
      {recipients.map((r) => (
        <SigSlot
          key={r.id}
          sig={r.signature}
          who={esc(r.name)}
          title={r.role === 'countersigner' ? 'Digitally countersigned' : 'Digitally signed'}
        />
      ))}
      {recipients.length === 0 && (
        <SigSlot sig={env.signature} who={esc(env.signerName)} title="Digitally signed" />
      )}
      {!recipients.some((r) => r.role === 'countersigner') && (
        <SigSlot
          sig={cs}
          who={`${esc(s.signerName)} — ${esc(s.signerTitle)}`}
          title="Digitally countersigned"
        />
      )}
    </div>
  );

  // 1. Sender customized this envelope inside Step 4 Preview: show exact edited pages!
  if (editedLayout && editedLayout.elements.length > 0) {
    return (
      <div className="doc-paper" style={{ padding: 20 }}>
        <ScaledEditedSheet layout={editedLayout} />
        <div
          style={{
            borderTop: '1px solid var(--line)',
            marginTop: 24,
            paddingTop: 12,
          }}
        >
          <div className="muted" style={{ marginBottom: 4 }}>
            ENVELOPE {env.id.toUpperCase()} · SIGNATURES
          </div>
          {sigBlock}
        </div>
      </div>
    );
  }

  // 2. Original uploaded PDF template: show exact PDF pages + signature slots.
  if (pdfPages && pdfPages.length > 0) {
    return (
      <div className="doc-paper" style={{ padding: 20 }}>
        {pdfPages.map((pg, idx) => (
          <img
            key={idx}
            src={pg.dataUrl}
            alt={`Document page ${idx + 1}`}
            style={{
              width: '100%',
              display: 'block',
              border: '1px solid var(--line)',
              borderRadius: 4,
              marginBottom: idx < pdfPages.length - 1 ? 16 : 0,
            }}
          />
        ))}
        <div
          style={{
            borderTop: '1px solid var(--line)',
            marginTop: 24,
            paddingTop: 12,
          }}
        >
          <div className="muted" style={{ marginBottom: 4 }}>
            ENVELOPE {env.id.toUpperCase()} · SIGNATURES
          </div>
          {sigBlock}
        </div>
      </div>
    );
  }

  // 3. Text-only fallback.
  const header = env.letterhead ? (
    <div className="lh-img">
      <img src={env.letterhead} alt="letterhead" />
      <small>ENVELOPE {env.id.toUpperCase()}</small>
    </div>
  ) : (
    <div className="lh">
      {esc(s.company).toUpperCase()}
      <small>
        {esc(s.address)} · ENVELOPE {env.id.toUpperCase()}
      </small>
    </div>
  );
  return (
    <div className="doc-paper">
      {header}
      {esc(env.body)}
      {sigBlock}
    </div>
  );
}
