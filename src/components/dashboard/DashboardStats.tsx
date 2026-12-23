import { useEffect } from 'react';
import { useEnvelopes, refreshEnvelopes } from '../../lib/useEnvelopes';
import { isExpired } from '../../lib/utils';

interface KpiCardProps {
  value: number;
  label: string;
  delta: string;
  deltaColor: string;
  iconBg: string;
  waveColor: string;
  icon: React.ReactNode;
}

function KpiCard({ value, label, delta, deltaColor, iconBg, waveColor, icon }: KpiCardProps) {
  return (
    <div className="dash-kpi">
      <div className="dash-kpi-icon" style={{ background: iconBg }}>
        {icon}
      </div>
      <div className="dash-kpi-body">
        <div className="dash-kpi-num">{value}</div>
        <div className="dash-kpi-label">{label}</div>
        <div className="dash-kpi-delta" style={{ color: deltaColor }}>
          {delta}
        </div>
      </div>
      <svg className="dash-kpi-wave" viewBox="0 0 180 100" fill="none" aria-hidden>
        <path
          d="M0 100C40 90 55 35 110 42C145 47 160 22 180 14V100H0Z"
          fill={waveColor}
          fillOpacity="0.45"
        />
        <path
          d="M40 100C80 95 95 58 140 60C160 61 172 48 180 42V100H40Z"
          fill={waveColor}
          fillOpacity="0.7"
        />
      </svg>
    </div>
  );
}

export function DashboardStats() {
  const e = useEnvelopes();
  useEffect(() => {
    refreshEnvelopes();
  }, []);

  const total = e.length;
  const sent = e.filter((x) => x.status === 'sent' && !isExpired(x)).length;
  const signed = e.filter((x) => x.status === 'signed').length;
  const completed = e.filter((x) => x.status === 'completed').length;

  const pct = (n: number) => (total > 0 ? `${Math.round((n / total) * 100)}% of total` : '0%');

  return (
    <div className="dash-kpi-grid">
      <KpiCard
        value={total}
        label="Total Envelopes"
        delta={total ? `↑ ${total} tracked` : '→ 0'}
        deltaColor="#5b3df5"
        iconBg="#efeaff"
        waveColor="#efeaff"
        icon={
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
            <rect x="3" y="5" width="18" height="14" rx="3" fill="#6c4dff" />
            <path d="M4.5 7l7.5 6 7.5-6" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        }
      />
      <KpiCard
        value={sent}
        label="Awaiting Signer"
        delta={sent ? `→ ${pct(sent)}` : '→ 0%'}
        deltaColor="#2563eb"
        iconBg="#e8f1ff"
        waveColor="#e6f1ff"
        icon={
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
            <circle cx="12" cy="12" r="8.5" stroke="#2563eb" strokeWidth="2.1" />
            <path d="M12 7.5V12l3 2" stroke="#2563eb" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        }
      />
      <KpiCard
        value={signed}
        label="Counter-Signature Pending"
        delta={signed ? `↑ ${pct(signed)}` : '→ 0%'}
        deltaColor="#16a34a"
        iconBg="#fff6e0"
        waveColor="#fff3d6"
        icon={
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M4 18h16M6.5 14.5c1.3-3.5 2.7-7.5 4.2-7.5 1.3 0 0 5.5 1.5 5.5 1.3 0 2.7-3.5 3.8-3.5 1 0 1 2 2.4 2"
              stroke="#ca8a04"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        }
      />
      <KpiCard
        value={completed}
        label="Completed"
        delta={completed ? `↑ ${pct(completed)}` : '→ 0%'}
        deltaColor="#16a34a"
        iconBg="#e5f8ee"
        waveColor="#dff6ea"
        icon={
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
            <circle cx="12" cy="12" r="9" fill="#16a34a" />
            <path d="M8.5 12.2l2.3 2.3 4.8-5" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        }
      />
    </div>
  );
}
