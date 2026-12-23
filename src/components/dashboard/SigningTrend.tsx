import { useEffect, useMemo, useState } from 'react';
import { useEnvelopes, refreshEnvelopes } from '../../lib/useEnvelopes';

type Range = 7 | 30 | 90;

function formatShortDay(d: Date): string {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

export function SigningTrend() {
  const envelopes = useEnvelopes();
  const [range, setRange] = useState<Range>(7);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    refreshEnvelopes();
  }, []);

  const series = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const buckets: { key: string; label: string; count: number }[] = [];
    const indexByKey = new Map<string, number>();

    for (let i = range - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const k = dayKey(d);
      indexByKey.set(k, buckets.length);
      buckets.push({ key: k, label: formatShortDay(d), count: 0 });
    }

    envelopes.forEach((env) => {
      const dates = new Set<string>();
      if (env.createdAt) {
        const d = new Date(env.createdAt);
        if (!Number.isNaN(d.getTime())) dates.add(dayKey(d));
      }
      env.events.forEach((ev) => {
        if (ev.type === 'signed' || ev.type === 'completed' || ev.type === 'sent') {
          const d = new Date(ev.at);
          if (!Number.isNaN(d.getTime())) dates.add(dayKey(d));
        }
      });
      dates.forEach((k) => {
        const idx = indexByKey.get(k);
        if (idx !== undefined) buckets[idx].count += 1;
      });
    });

    // For 30D / 90D keep the plotted line legible by grouping into ~7-10 points.
    if (range > 7) {
      const chunkCount = 7;
      const chunkSize = Math.ceil(buckets.length / chunkCount);
      const grouped: { key: string; label: string; count: number }[] = [];
      for (let i = 0; i < buckets.length; i += chunkSize) {
        const slice = buckets.slice(i, i + chunkSize);
        const sum = slice.reduce((acc, b) => acc + b.count, 0);
        grouped.push({
          key: slice[slice.length - 1].key,
          label: slice[slice.length - 1].label,
          count: sum,
        });
      }
      return grouped;
    }

    return buckets;
  }, [envelopes, range]);

  const W = 540;
  const H = 205;
  const padL = 32;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const rawMax = Math.max(...series.map((s) => s.count), 0);
  const yMax = Math.max(4, Math.ceil(rawMax / 2) * 2);
  const yTicks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax].map((v) => Math.round(v));

  const points = series.map((s, i) => {
    const x =
      series.length === 1
        ? padL + plotW / 2
        : padL + (i / (series.length - 1)) * plotW;
    const y = padT + plotH - (s.count / yMax) * plotH;
    return { x, y, ...s };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(
          1,
        )} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="dash-card">
      <div className="dash-card-head">
        <div className="dash-card-title">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M4 17l6-6 4 4 6-7M15 8h5v5"
              stroke="#5b3df5"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Signing Trend</span>
        </div>
        <div className="dash-pills" role="group" aria-label="Trend range">
          {([7, 30, 90] as Range[]).map((r) => (
            <button
              key={r}
              type="button"
              className={`dash-pill ${range === r ? 'on' : ''}`}
              onClick={() => {
                setRange(r);
                setHoverIdx(null);
              }}
            >
              {r}D
            </button>
          ))}
        </div>
      </div>

      <div className="dash-chart-wrap">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: '100%', height: '100%', overflow: 'visible' }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="dashTrendGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6c4dff" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#6c4dff" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {yTicks.map((tv) => {
            const y = padT + plotH - (tv / yMax) * plotH;
            return (
              <g key={tv}>
                <line
                  x1={padL}
                  x2={W - padR}
                  y1={y}
                  y2={y}
                  stroke="#eef0f7"
                  strokeWidth="1"
                />
                <text
                  x={padL - 10}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#7c839c"
                  fontWeight="500"
                >
                  {tv}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#dashTrendGrad)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#6c4dff"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {points.map((p, i) => (
            <g key={p.key} onMouseEnter={() => setHoverIdx(i)} style={{ cursor: 'pointer' }}>
              <circle cx={p.x} cy={p.y} r="14" fill="transparent" />
              <circle
                cx={p.x}
                cy={p.y}
                r={hoverIdx === i ? 6 : 4.5}
                fill="#5b3df5"
                stroke="#ffffff"
                strokeWidth="2"
              />
              <text
                x={p.x}
                y={H - 10}
                textAnchor="middle"
                fontSize="11"
                fill="#606782"
                fontWeight="500"
              >
                {p.label}
              </text>
            </g>
          ))}

          {hovered && (
            <g pointerEvents="none">
              <rect
                x={Math.min(W - 96, Math.max(8, hovered.x - 42))}
                y={Math.max(0, hovered.y - 38)}
                width="84"
                height="26"
                rx="7"
                fill="#191c30"
              />
              <text
                x={Math.min(W - 54, Math.max(50, hovered.x))}
                y={Math.max(17, hovered.y - 21)}
                textAnchor="middle"
                fontSize="11"
                fill="#ffffff"
                fontWeight="600"
              >
                {hovered.label}: {hovered.count}
              </text>
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
