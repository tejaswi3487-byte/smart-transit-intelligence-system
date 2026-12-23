import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Gauge, Users } from 'lucide-react';
import Badge, { CROWDING_TONE, SEVERITY_TONE } from '../../components/Badge';
import Card from '../../components/Card';
import DataTable from '../../components/DataTable';
import OccupancyByHourChart from '../../components/OccupancyByHourChart';
import PageHeader from '../../components/PageHeader';
import ProgressBar from '../../components/ProgressBar';
import StatCard from '../../components/StatCard';
import { apiRequest } from '../../lib/api';

const LEVEL_BAR_TONE = { High: 'rose', Moderate: 'amber', Low: 'teal' };

export default function Overcrowding() {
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
    return () => { active = false; };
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
        const level = occupancyPct >= 90 ? 'High' : occupancyPct >= 70 ? 'Moderate' : 'Low';
        return { route: item.route, routeName: item.routeName, occupancyPct: Math.min(occupancyPct, 100), level };
      })
      .sort((a, b) => b.occupancyPct - a.occupancyPct);
  }, [allocation]);

  const windowCrowding = (allocation?.optimized?.summary?.byWindow || []).map((item) => ({
    hour: item.timeWindow.slice(0, 2) || '00',
    label: item.label,
    occupancyPct: item.capacityUtilizationPct,
  }));

  const alerts = useMemo(() => {
    if (!allocation?.rows) return [];
    return allocation.rows
      .filter((row) => row.optimized.capacityUtilizationPct >= 90)
      .map((row, index) => ({
        id: `A-${index + 1}`,
        route: row.route,
        stop: row.routeName,
        timeWindow: row.optimized.timeWindowLabel,
        occupancyPct: row.optimized.capacityUtilizationPct,
        severity: row.optimized.capacityUtilizationPct >= 100 ? 'High' : 'Medium',
        suggestion: 'Add buses or shift demand to another time window.',
      }));
  }, [allocation]);

  const activeAlerts = alerts;
  const highAlerts = alerts.filter((item) => item.severity === 'High');
  const highest = routeCrowding[0] || { route: '—', occupancyPct: 0 };
  const busiestHour = windowCrowding.reduce((best, item) => (item.occupancyPct > (best?.occupancyPct || 0) ? item : best), windowCrowding[0] || { hour: '00', occupancyPct: 0 });

  const alertColumns = [
    { key: 'id', header: 'Alert', render: (row) => <span className="text-xs font-semibold text-slate-400">{row.id}</span> },
    { key: 'route', header: 'Route', render: (row) => <Badge tone="info">{row.route}</Badge> },
    { key: 'stop', header: 'Route name', render: (row) => <span className="whitespace-nowrap font-medium text-slate-800">{row.stop}</span> },
    { key: 'timeWindow', header: 'Time window', render: (row) => <span className="whitespace-nowrap text-slate-500">{row.timeWindow}</span> },
    { key: 'occupancyPct', header: 'Occupancy', align: 'right', render: (row) => <span className={`font-semibold ${row.occupancyPct >= 100 ? 'text-rose-600' : row.occupancyPct >= 90 ? 'text-amber-600' : 'text-teal-600'}`}>{row.occupancyPct}%</span> },
    { key: 'severity', header: 'Severity', render: (row) => <Badge tone={SEVERITY_TONE[row.severity] || 'neutral'} dot>{row.severity}</Badge> },
    { key: 'suggestion', header: 'Suggested action', render: (row) => <span className="text-slate-600">{row.suggestion}</span> },
  ];

  if (error && !allocation) {
    return (
      <div className="space-y-6">
        <PageHeader title="Overcrowding Analysis" description="Occupancy from the allocation model." badge={<Badge tone="warning">Backend data</Badge>} />
        <Notice tone="danger">{error} Start the Flask backend.</Notice>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Overcrowding Analysis" description="See when and where buses are full. Alerts start when occupancy reaches 90%." badge={<Badge tone="info">Backend allocation data</Badge>} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={AlertTriangle} label="Active alerts" value={activeAlerts.length} hint="90% occupancy or more" tone="rose" />
        <StatCard icon={AlertTriangle} label="High severity" value={highAlerts.length} hint="Need action now" tone="amber" />
        <StatCard icon={Gauge} label="Highest occupancy" value={`${highest.occupancyPct}%`} hint={highest.route} tone="blue" />
        <StatCard icon={Users} label="Busiest time window" value={busiestHour.label || busiestHour.hour} hint={`${busiestHour.occupancyPct}% capacity use`} tone="teal" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Occupancy by hour" subtitle="Optimized allocation capacity use">
          <OccupancyByHourChart data={windowCrowding} />
        </Card>

        <Card title="Occupancy by route" subtitle="Predicted peak occupancy, highest first" action={<div className="flex items-center gap-1.5"><Badge tone="danger">High</Badge><Badge tone="warning">Moderate</Badge><Badge tone="success">Low</Badge></div>}>
          <div className="thin-scroll grid max-h-72 gap-x-8 gap-y-4 overflow-y-auto pr-1 sm:grid-cols-2">
            {loading && <p className="text-sm text-slate-500">Loading occupancy data…</p>}
            {routeCrowding.map((item) => (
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
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card title="Overcrowding alerts" subtitle="Route-windows at 90% or more" padded={false}>
        <DataTable columns={alertColumns} rows={alerts} keyField="id" emptyText="No overcrowded route-windows in the current allocation." />
      </Card>
    </div>
  );
}
