import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, TrendingDown } from 'lucide-react';
import Badge, { CROWDING_TONE } from '../../components/Badge';
import Card from '../../components/Card';
import Notice from '../../components/Notice';
import OccupancyByHourChart from '../../components/OccupancyByHourChart';
import PageHeader from '../../components/PageHeader';
import ProgressBar from '../../components/ProgressBar';
import StatCard from '../../components/StatCard';
import { apiRequest } from '../../lib/api';
import { formatNumber } from '../../lib/format';

const LEVEL_BAR_TONE = { High: 'rose', Moderate: 'amber', Low: 'teal' };

function levelFor(pct) {
  if (pct >= 90) return 'High';
  if (pct >= 70) return 'Moderate';
  return 'Low';
}

export default function PortalCrowding() {
  const [allocation, setAllocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    apiRequest('/allocation')
      .then((data) => {
        if (active) {
          setAllocation(data);
          setError(null);
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Cannot reach the backend.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const routeCrowding = useMemo(() => {
    if (!allocation?.rows) return [];
    const byRoute = new Map();
    for (const row of allocation.rows) {
      const current = byRoute.get(row.route) || { route: row.route, routeName: row.routeName, demand: 0, capacity: 0 };
      current.demand += row.optimized.predictedDemand || 0;
      current.capacity += row.optimized.capacity || 0;
      byRoute.set(row.route, current);
    }
    return [...byRoute.values()]
      .map((item) => {
        const occupancyPct = item.capacity ? Math.round((item.demand / item.capacity) * 100) : 0;
        const level = levelFor(occupancyPct);
        return {
          route: item.route,
          routeName: item.routeName,
          occupancyPct: Math.min(occupancyPct, 100),
          level,
          note: `${formatNumber(item.demand)} predicted passengers, ${formatNumber(item.capacity)} optimized capacity`,
        };
      })
      .sort((a, b) => b.occupancyPct - a.occupancyPct);
  }, [allocation]);

  const windowCrowding = useMemo(() => {
    return (allocation?.optimized?.summary?.byWindow || []).map((item) => ({
      hour: item.timeWindow,
      occupancyPct: item.capacityUtilizationPct,
      label: item.label,
    }));
  }, [allocation]);

  const sortedRoutes = routeCrowding;
  const busiest = windowCrowding.reduce((best, item) => (item.occupancyPct > (best?.occupancyPct || 0) ? item : best), null);
  const highCrowdingRoutes = routeCrowding.filter((item) => item.occupancyPct >= 90).length;

  if (error && !allocation) {
    return (
      <div className="space-y-6">
        <PageHeader title="Crowding Information" description="Predicted crowding from the backend allocation model." badge={<Badge tone="warning">Backend data</Badge>} />
        <Notice tone="danger">{error} Start the Flask backend to load crowding data.</Notice>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Crowding Information"
        description="Check predicted crowding by route and time window before you travel."
        badge={<Badge tone="info">Predicted from backend allocation</Badge>}
      />

      <Notice tone="info">
        Crowding levels are estimates from the allocation model. They are not live GPS or sensor data.
      </Notice>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={TrendingDown} label="Routes shown" value={sortedRoutes.length} hint="From allocation model" tone="teal" />
        <StatCard icon={AlertTriangle} label="High crowding routes" value={highCrowdingRoutes} hint="90% occupancy or more" tone="rose" />
        <StatCard icon={CheckCircle2} label="Busiest time window" value={busiest ? busiest.label || busiest.hour : '—'} hint={busiest ? `${busiest.occupancyPct}% capacity use` : 'Loading…'} tone="blue" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Occupancy by time window" subtitle="Optimized allocation capacity use">
          <OccupancyByHourChart data={windowCrowding.map((item) => ({ hour: item.label || item.hour, occupancyPct: item.occupancyPct }))} />
        </Card>

        <Card title="Occupancy by route" subtitle="Predicted peak occupancy, highest first" action={<div className="flex items-center gap-1.5"><Badge tone="danger">High</Badge><Badge tone="warning">Moderate</Badge><Badge tone="success">Low</Badge></div>}>
          <div className="thin-scroll grid max-h-72 gap-x-8 gap-y-4 overflow-y-auto pr-1 sm:grid-cols-2">
            {loading && <p className="text-sm text-slate-500">Loading crowding data…</p>}
            {sortedRoutes.map((item) => (
              <div key={item.route}>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-semibold text-slate-800">{item.route}</span>
                  <span className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500">{item.occupancyPct}%</span>
                    <Badge tone={CROWDING_TONE[item.level] || 'neutral'}>{item.level}</Badge>
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-500">{item.routeName}</p>
                <ProgressBar value={Math.min(item.occupancyPct, 100)} tone={LEVEL_BAR_TONE[item.level] || 'teal'} className="mt-2" />
                <p className="mt-1 text-xs text-slate-400">{item.note}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
