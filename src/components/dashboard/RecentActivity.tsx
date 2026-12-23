import { useEffect } from 'react';
import { useEnvelopes, refreshEnvelopes } from '../../lib/useEnvelopes';
import { fmt } from '../../lib/utils';

export function RecentActivity({ onViewAll }: { onViewAll?: () => void }) {
  const envelopes = useEnvelopes();
  useEffect(() => {
    refreshEnvelopes();
  }, []);

  const acts = envelopes
    .flatMap((x) => x.events.map((ev) => ({ ...ev, env: x.title })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);

  return (
    <div className="dash-card">
      <div className="dash-card-head">
        <div className="dash-card-title">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
            <circle cx="12" cy="12" r="8.5" stroke="#5b3df5" strokeWidth="2" />
            <path d="M12 7.5V12l3 2" stroke="#5b3df5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Recent Activity</span>
        </div>
        {onViewAll && (
          <button type="button" className="dash-view-all" onClick={onViewAll}>
            View All →
          </button>
        )}
      </div>

      {!acts.length ? (
        <div className="empty" style={{ padding: '28px 16px' }}>
          <div className="big">No activity yet</div>
          Create your first envelope from the Envelopes tab.
        </div>
      ) : (
        <div className="dash-timeline">
          {acts.map((a, i) => (
            <div className="dash-tl-row" key={i}>
              <span className="dash-tl-dot" aria-hidden />
              <div className="dash-tl-left">
                <div className="dash-tl-icon">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                    <path
                      d="M6.5 3.5h8L18.5 8v12.5h-12v-17z"
                      stroke="#2563eb"
                      strokeWidth="1.9"
                      strokeLinejoin="round"
                    />
                    <path d="M14 3.5V8.5h4.5M9.5 12.5h5M9.5 16h3.5" stroke="#2563eb" strokeWidth="1.7" strokeLinecap="round" />
                  </svg>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="dash-tl-title">{a.env}</div>
                  <div className="dash-tl-sub">{a.label}</div>
                </div>
              </div>
              <div className="dash-tl-time">{fmt(a.at)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
