import { useEffect, useState } from 'react';
import { useDb } from '../../lib/useDb';
import { esc, fmt } from '../../lib/utils';
import { loadTemplatePdfImages, type RenderedPdfPage } from '../../lib/pdfPages';
import type { Envelope } from '../../types/envelope';
import type { Signature } from '../../types/signature';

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

export function DocumentViewer({ env }: { env: Envelope }) {
  const db = useDb();
  const s = db.settings;
  const [pdfPages, setPdfPages] = useState<RenderedPdfPage[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPdfPages(null);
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
  }, [env.templateId]);

  // Prefer the recipients list when available; fall back to the single signer.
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

  // When the template is an uploaded PDF, show the exact original PDF pages
  // (preserving logo, header, yellow bar, typography & footer) + signature slots.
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
