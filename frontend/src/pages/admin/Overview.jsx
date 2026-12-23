import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, BarChart3, Bus, CheckCircle2, Clock, Gauge, Map, MessageSquare, TrendingUp } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import Badge from '../../components/Badge';
import Card from '../../components/Card';
import DataTable from '../../components/DataTable';
import Notice from '../../components/Notice';
import PageHeader from '../../components/PageHeader';
import StatCard from '../../components/StatCard';
import { apiRequest } from '../../lib/api';
import { complaintCode, formatDateTime, formatNumber } from '../../lib/format';
import { useEffect, useState } from 'react';

const FLEET_COLORS = { 'On Route': '#2563eb', Available: '#14b8a6', Maintenance: '#f59e0b' };

export default function Overview() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    apiRequest('/overview')
      .then((data) => {
        if (active) {
          setOverview(data);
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

  if (error && !overview) {
    return (
      <div className="space-y-6">
        <PageHeader title="Overview Dashboard" description="Fleet, demand, allocation, disruptions and complaints from the backend." badge={<Badge tone="info">Live backend data</Badge>} />
        <Notice tone="danger">{error} Start the Flask backend to load overview data.</Notice>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="space-y-6">
        <PageHeader title="Overview Dashboard" description="Loading overview data…" badge={<Badge tone="info">Live backend data</Badge>} />
        <Card title="Loading overview"><p className="text-sm text-slate-500">{loading ? 'Loading…' : 'No overview data.'}</p></Card>
      </div>
    );
  }

  const fleet = overview.fleet || {};
  const allocation = overview.allocation || {};
  const baseline = allocation.baseline || {};
  const optimized = allocation.optimized || {};
  const comparison = allocation.comparison || {};
  const unavailableBuses = (fleet.maintenance || 0);
  const commonComplaints = Object.entries(overview.complaintCounts || {}).sort((a, b) => b[1] - a[1]);

  const topRouteColumns = [
    { key: 'route', header: 'Route', render: (row) => <Badge tone="info">{row.route}</Badge> },
    { key: 'routeName', header: 'Route name', render: (row) => <span className="font-medium text-slate-800">{row.routeName}</span> },
    { key: 'predicted', header: 'Predicted demand', align: 'right', render: (row) => <span className="font-semibold text-slate-900">{formatNumber(row.predicted)}</span> },
  ];

  const complaintColumns = [
    { key: 'category', header: 'Category', render: (row) => <span className="font-medium text-slate-800">{row.category}</span> },
    { key: 'count', header: 'Count', align: 'right', render: (row) => <span className="font-semibold text-slate-900">{row.count}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview Dashboard"
        description="Fleet, demand, allocation, disruptions and complaints from the backend. All values are simulated planning data."
        badge={<Badge tone="info" dot>Live backend data</Badge>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Bus} label="Total buses" value={fleet.totalBuses} hint="From the fleet table" tone="blue" />
        <StatCard icon={CheckCircle2} label="Available buses" value={fleet.available} hint="Ready for dispatch" tone="teal" />
        <StatCard icon={AlertTriangle} label="Unavailable buses" value={unavailableBuses} hint="In maintenance" tone="amber" />
        <StatCard icon={Map} label="Total routes" value={overview.activeRoutes} hint={`${overview.stopsCount} bus stops`} tone="indigo" />
        <StatCard icon={TrendingUp} label="Predicted passenger demand" value={formatNumber(overview.predictedDemandToday)} hint="Forecast for today" tone="blue" />
        <StatCard icon={AlertTriangle} label="Active disruptions" value={overview.activeDisruptions} hint="Simulated scenarios" tone="rose" />
        <StatCard icon={MessageSquare} label="Open complaints" value={overview.openComplaints} hint="From SQLite" tone="amber" />
        <StatCard icon={BarChart3} label="Estimated unserved passengers" value={formatNumber(optimized.unservedPassengers)} hint="Optimized allocation" tone="rose" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Bus} label="Baseline allocated buses" value={baseline.busesAssignedTotal} hint="Current fixed allocation" tone="indigo" />
        <StatCard icon={Bus} label="Optimized allocated buses" value={optimized.busesAssignedTotal} hint="PuLP result" tone="teal" />
        <StatCard icon={Clock} label="Estimated waiting time" value={`${optimized.averageWaitMinutes} min`} hint={`Baseline ${baseline.averageWaitMinutes} min`} tone="amber" />
        <StatCard icon={Gauge} label="Estimated bus utilization" value={`${optimized.fleetUtilizationPct}%`} hint={`Baseline ${baseline.fleetUtilizationPct}%`} tone="blue" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="High-demand routes" subtitle="Predicted demand by route" action={<Link to="/admin/demand" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700">Demand <ArrowRight className="h-4 w-4" /></Link>}>
          <DataTable columns={topRouteColumns} rows={overview.topRoutes || []} keyField="route" emptyText="No route forecast available." />
        </Card>

        <Card title="Fleet status" subtitle={`${fleet.totalBuses} buses in total`}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={overview.fleetStatus || []} dataKey="value" nameKey="name" innerRadius={48} outerRadius={82} paddingAngle={2} strokeWidth={0}>
                  {(overview.fleetStatus || []).map((entry) => (
                    <Cell key={entry.name} fill={FLEET_COLORS[entry.name] || '#64748b'} />
                  ))}
                </Pie>
                <Tooltip formatter={(value, name) => [value, name]} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Most common complaint categories" subtitle="Counts from SQLite" padded={false}>
          <DataTable columns={complaintColumns} rows={commonComplaints.map(([category, count]) => ({ category, count }))} keyField="category" emptyText="No complaints yet." />
        </Card>

        <Card title="Recent complaints" subtitle="Newest first" padded={false} action={<Link to="/admin/complaints" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700">Complaints <ArrowRight className="h-4 w-4" /></Link>}>
          <ul className="divide-y divide-slate-100 px-5">
            {(overview.recentComplaints || []).map((item) => (
              <li key={item.id} className="py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800">{item.passenger} <span className="font-normal text-slate-400">{complaintCode(item.id)}</span></span>
                  <Badge tone="info">{item.category}</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-500">{item.route} · {formatDateTime(item.createdAt)}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Notice>
        Demand and allocation come from the saved forecasting model and PuLP optimizer. Fleet, routes, complaints and disruptions come from SQLite. All data is simulated.
      </Notice>
    </div>
  );
}
