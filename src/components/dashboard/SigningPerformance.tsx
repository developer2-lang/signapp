import { useEffect, useMemo, useState } from 'react';
import { useEnvelopes, refreshEnvelopes } from '../../lib/useEnvelopes';
import { hoursBetween, fmtHrs, isStale, isExpired } from '../../lib/utils';
import type { Envelope } from '../../types/envelope';

function avg(pairs: (number | null)[]): number | null {
  const v = pairs.filter((x) => x != null) as number[];
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

function between(e: Envelope, a: string, b: string): number | null {
  const A = e.events.find((ev) => ev.type === a);
  const B = e.events.find((ev) => ev.type === b);
  return A && B ? hoursBetween(A.at, B.at) : null;
}

export function SigningPerformance() {
  const all = useEnvelopes();
  const [days, setDays] = useState<7 | 30 | 90>(7);

  useEffect(() => {
    refreshEnvelopes();
  }, []);

  const e = useMemo(() => {
    const cutoff = Date.now() - days * 864e5;
    const recent = all.filter((x) => new Date(x.createdAt).getTime() >= cutoff);
    return recent.length > 0 ? recent : all;
  }, [all, days]);

  const dispatched = e.filter((x) => x.events.some((ev) => ev.type === 'sent'));
  const rate = dispatched.length
    ? Math.round((100 * dispatched.filter((x) => x.status === 'completed').length) / dispatched.length)
    : 0;
  const avgSign = avg(e.map((x) => between(x, 'sent', 'signed')));
  const avgTotal = avg(e.map((x) => between(x, 'sent', 'completed')));
  const staleN = e.filter(isStale).length;
  const expN = e.filter(isExpired).length;

  const r = 56;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.max(0, Math.min(100, rate)) / 100) * circ;

  return (
    <div className="dash-card">
      <div className="dash-card-head">
        <div className="dash-card-title">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
            <rect x="4" y="11" width="3.5" height="9" rx="1.2" stroke="#5b3df5" strokeWidth="1.9" />
            <rect x="10.2" y="5" width="3.5" height="15" rx="1.2" stroke="#5b3df5" strokeWidth="1.9" />
            <rect x="16.5" y="13" width="3.5" height="7" rx="1.2" stroke="#5b3df5" strokeWidth="1.9" />
          </svg>
          <span>Signing performance</span>
        </div>
        <select
          className="dash-select"
          value={days}
          onChange={(ev) => setDays(Number(ev.target.value) as 7 | 30 | 90)}
          aria-label="Performance period"
        >
          <option value={7}>Last 7 Days</option>
          <option value={30}>Last 30 Days</option>
          <option value={90}>Last 90 Days</option>
        </select>
      </div>

      <div className="dash-perf-body">
        <div className="dash-donut">
          <svg width="146" height="146" viewBox="0 0 146 146" aria-label={`Completion rate ${rate}%`}>
            <defs>
              <linearGradient id="dashDonutGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#8565ff" />
                <stop offset="100%" stopColor="#5b3df5" />
              </linearGradient>
            </defs>
            <circle cx="73" cy="73" r={r} fill="none" stroke="#eceaf8" strokeWidth="14" />
            <circle
              cx="73"
              cy="73"
              r={r}
              fill="none"
              stroke="url(#dashDonutGrad)"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={offset}
              transform="rotate(-90 73 73)"
            />
          </svg>
          <div className="dash-donut-center">
            <div className="dash-donut-pct">{dispatched.length ? `${rate}%` : '—'}</div>
            <div className="dash-donut-sub">
              Completion
              <br />
              Rate
            </div>
          </div>
        </div>

        <div className="dash-mini-grid">
          <div className="dash-mini-item">
            <div className="dash-mini-icon" style={{ background: '#efeaff' }}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M21 3L10 14M21 3l-7 18-4-7-7-4 18-7z" stroke="#6c4dff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <div className="dash-mini-val">{fmtHrs(avgSign)}</div>
              <div className="dash-mini-lbl">Avg Send → Sign</div>
            </div>
          </div>

          <div className="dash-mini-item">
            <div className="dash-mini-icon" style={{ background: '#efeaff' }}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden>
                <circle cx="12" cy="12" r="8.5" stroke="#6c4dff" strokeWidth="2" />
                <path d="M12 7.5V12l3 2" stroke="#6c4dff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <div className="dash-mini-val">{fmtHrs(avgTotal)}</div>
              <div className="dash-mini-lbl">Avg Total Turnaround</div>
            </div>
          </div>

          <div className="dash-mini-item">
            <div className="dash-mini-icon" style={{ background: '#efeaff' }}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M6 3h12M6 21h12M8 3c0 4 4 6 4 9s-4 5-4 9M16 3c0 4-4 6-4 9s4 5 4 9" stroke="#6c4dff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <div className="dash-mini-val" style={{ color: staleN ? 'var(--warn)' : undefined }}>
                {staleN}
              </div>
              <div className="dash-mini-lbl">Stale (&gt;72h)</div>
            </div>
          </div>

          <div className="dash-mini-item">
            <div className="dash-mini-icon" style={{ background: '#fff4df' }}>
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M12 4L3 20h18L12 4z" stroke="#d97706" strokeWidth="2" strokeLinejoin="round" />
                <path d="M12 10v4M12 17h.01" stroke="#d97706" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <div className="dash-mini-val" style={{ color: expN ? 'var(--danger)' : undefined }}>
                {expN}
              </div>
              <div className="dash-mini-lbl">Expired</div>
            </div>
          </div>
        </div>
      </div>

      <div className="dash-benchmark">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }} aria-hidden>
          <path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.7.5 1.1 1.3 1.2 2.1h4.6c.1-.8.5-1.6 1.2-2.1A6 6 0 0012 3z" stroke="#6c4dff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>
          <strong>Benchmark:</strong> industry completion target is 95%+; ~80% of e-signed agreements
          complete within a day. Stale envelopes are the ones to nudge.
        </span>
      </div>
    </div>
  );
}
