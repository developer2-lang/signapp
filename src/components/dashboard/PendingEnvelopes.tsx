import { useEffect } from 'react';
import { useEnvelopes, refreshEnvelopes } from '../../lib/useEnvelopes';
import { isStale, isExpired, fmt } from '../../lib/utils';
import { sendEnvelopeEmail } from '../../services/email';
import { adminExtend } from '../../services/envelopes';
import { pushToast } from '../../lib/toast';
import type { Envelope } from '../../types/envelope';

function DocBadge({ bg, color }: { bg: string; color: string }) {
  return (
    <div className="dash-doc-badge" style={{ background: bg }}>
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M6 3.5h8.5L19 8v12.5H6v-17z"
          stroke={color}
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <path d="M14 3.5V8.5h5M9 12.5h6M9 16h4" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function PendingEnvelopes({
  onOpenEnvelope,
  onViewAll,
}: {
  onOpenEnvelope: (id: string) => void;
  onViewAll?: () => void;
}) {
  const items = useEnvelopes();
  useEffect(() => {
    refreshEnvelopes();
  }, []);

  const rows: { x: Envelope; kind: 'counter' | 'stale' | 'expired' }[] = [];
  items.filter((x) => x.status === 'signed').forEach((x) => rows.push({ x, kind: 'counter' }));
  items.filter(isStale).forEach((x) => rows.push({ x, kind: 'stale' }));
  items.filter(isExpired).forEach((x) => rows.push({ x, kind: 'expired' }));

  const resend = async (x: Envelope) => {
    const res = await sendEnvelopeEmail(x.id);
    if (res.ok) {
      pushToast('Reminder email sent ✓');
      refreshEnvelopes();
    } else {
      pushToast(res.error || 'Email failed');
    }
  };

  const extend = async (x: Envelope) => {
    const e = await adminExtend(x.id, 7);
    pushToast('Expiry extended +7 days');
    refreshEnvelopes();
    onOpenEnvelope(e.id);
  };

  return (
    <div className="dash-card">
      <div className="dash-card-head">
        <div className="dash-card-title">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M13 2L4.5 13H11l-1 9 8.5-11H12l1-9z"
              fill="#6c4dff"
              stroke="#5b3df5"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
          <span>Needs your action</span>
        </div>
        {onViewAll && (
          <button type="button" className="dash-view-all" onClick={onViewAll}>
            View All →
          </button>
        )}
      </div>

      {!rows.length ? (
        <div className="empty" style={{ padding: '28px 16px' }}>
          <div className="big">Nothing pending on your side</div>
          Countersignatures, stale envelopes and expiries will appear here.
        </div>
      ) : (
        <div>
          {rows.map(({ x, kind }, idx) => {
            const isAlt = idx % 2 === 1;
            if (kind === 'counter') {
              return (
                <div className="dash-action-row" key={x.id}>
                  <div className="dash-action-left">
                    <DocBadge
                      bg={isAlt ? '#e5f8ee' : '#e8f1ff'}
                      color={isAlt ? '#16a34a' : '#2563eb'}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div className="dash-action-title">{x.title}</div>
                      <div className="dash-action-sub">
                        {x.signerName} signed{' '}
                        {fmt(x.events.find((ev) => ev.type === 'signed')?.at || x.updatedAt)} · your
                        countersignature is pending
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="dash-cta"
                    onClick={() => onOpenEnvelope(x.id)}
                  >
                    Countersign →
                  </button>
                </div>
              );
            }
            if (kind === 'stale') {
              return (
                <div className="dash-action-row" key={x.id}>
                  <div className="dash-action-left">
                    <DocBadge bg="#fff6e0" color="#ca8a04" />
                    <div style={{ minWidth: 0 }}>
                      <div className="dash-action-title">{x.title}</div>
                      <div className="dash-action-sub">
                        Sent to {x.signerName}, no activity for 72h+{' '}
                        {x.reminders ? `· ${x.reminders} reminder${x.reminders > 1 ? 's' : ''} sent` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="dash-cta ghost"
                    onClick={() => resend(x)}
                  >
                    Resend email ✉
                  </button>
                </div>
              );
            }
            return (
              <div className="dash-action-row" key={x.id}>
                <div className="dash-action-left">
                  <DocBadge bg="#feecec" color="#b3261e" />
                  <div style={{ minWidth: 0 }}>
                    <div className="dash-action-title">{x.title}</div>
                    <div className="dash-action-sub">
                      Access code expired {fmt(x.expiresAt || '')} — {x.signerName} can no longer sign
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="dash-cta ghost"
                  onClick={() => extend(x)}
                >
                  Extend +7 days
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
