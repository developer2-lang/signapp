import { DashboardStats } from '../components/dashboard/DashboardStats';
import { SigningPerformance } from '../components/dashboard/SigningPerformance';
import { SigningTrend } from '../components/dashboard/SigningTrend';
import { PendingEnvelopes } from '../components/dashboard/PendingEnvelopes';
import { RecentActivity } from '../components/dashboard/RecentActivity';

export function Dashboard({
  onOpenEnvelope,
  onViewAllEnvelopes,
}: {
  onOpenEnvelope: (id: string) => void;
  onViewAllEnvelopes?: () => void;
}) {
  return (
    <div className="dash-wrap">
      <DashboardStats />
      <div className="dash-mid-grid">
        <SigningPerformance />
        <SigningTrend />
      </div>
      <div className="dash-bot-grid">
        <PendingEnvelopes onOpenEnvelope={onOpenEnvelope} onViewAll={onViewAllEnvelopes} />
        <RecentActivity onViewAll={onViewAllEnvelopes} />
      </div>
    </div>
  );
}
