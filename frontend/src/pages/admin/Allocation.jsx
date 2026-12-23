// Intelligent bus fleet allocation page.
// Results come from the live PuLP optimizer in the Flask backend
// (GET /api/allocation). Baseline = current fixed allocation stored in SQLite.
// All demand inputs are model forecasts trained on synthetic data.
// The optimizer gives planning recommendations only and does not change real
// transport schedules.

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  Clock,
  Gauge,
  RefreshCw,
  Shuffle,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import Badge from '../../components/Badge';
import Card from '../../components/Card';
import DataTable from '../../components/DataTable';
import MapView from '../../components/MapView';
import Notice from '../../components/Notice';
import PageHeader from '../../components/PageHeader';
import StatCard from '../../components/StatCard';
import { routes, stopsById } from '../../data/sampleData';
import { apiRequest } from '../../lib/api';
import { formatDateTime, formatNumber } from '../../lib/format';

const WINDOW_SHORT = {
  morning: 'Morning',
  midday: 'Afternoon',
  evening: 'Evening',
  night: 'Night',
};

function fmtPct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `${Number(value).toFixed(1)}%`;
}

function fmtWait(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `${Number(value).toFixed(1)} min`;
}

function fmtFreq(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `${Number(value).toFixed(2)}/h`;
}

function pair(base, optimal, formatter = formatNumber) {
  return `${formatter(base)} → ${formatter(optimal)}`;
}

function signed(value, digits = 0, suffix = '') {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const number = Number(value);
  const sign = number > 0 ? '+' : number < 0 ? '−' : '';
  return `${sign}${Math.abs(number).toFixed(digits)}${suffix}`;
}

function DiffBadge({ value }) {
  if (!value) return <span className="text-xs text-slate-400">0</span>;
  return <Badge tone={value > 0 ? 'success' : 'warning'}>{signed(value)}</Badge>;
}

function WindowBadge({ value }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        value > 0
          ? 'bg-emerald-50 text-emerald-700'
          : value < 0
            ? 'bg-amber-50 text-amber-700'
            : 'bg-slate-100 text-slate-500'
      }`}
    >
      {value > 0 ? `+${value}` : value}
    </span>
  );
}

export default function Allocation() {
  const [allocation, setAllocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [windowFilter, setWindowFilter] = useState('all');
  const [chartWindow, setChartWindow] = useState('morning');

  const loadAllocation = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await apiRequest('/allocation');
      setAllocation(data);
      setError(null);
    } catch (requestError) {
      setError(requestError.message || 'Cannot reach the backend.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAllocation();
  }, [loadAllocation]);

  const header = (
    <PageHeader
      title="Intelligent Bus Fleet Allocation"
      description="Use the PuLP optimizer to spread a limited bus fleet across routes and time windows, then compare the result with the current fixed allocation."
      badge={<Badge tone="info">PuLP optimizer · live backend result</Badge>}
      actions={
        <button
          type="button"
          onClick={loadAllocation}
          disabled={refreshing}
          className="btn-primary disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Recalculating…' : 'Recalculate'}
        </button>
      }
    />
  );

  if (error && !allocation) {
    return (
      <div className="space-y-6">
        {header}
        <Notice tone="danger" icon={AlertTriangle}>
          {error} Start the Flask backend to calculate the allocation from the stored
          demand, routes, buses and baseline data.
        </Notice>
      </div>
    );
  }

  if (!allocation) {
    return (
      <div className="space-y-6">
        {header}
        <Card title="Loading allocation">
          <p className="text-sm text-slate-500">
            {loading
              ? 'Solving the PuLP allocation model with live backend data…'
              : 'No allocation data is available.'}
          </p>
        </Card>
      </div>
    );
  }

  const { inputs, optimizer, modelForecast, baseline, optimized, comparison, rows, explanations } =
    allocation;
  const baseSummary = baseline.summary;
  const optSummary = optimized.summary;
  const metrics = comparison.metrics;
  const windows = inputs.timeWindows || [];
  const windowOrder = Object.fromEntries(windows.map((item, index) => [item.id, index]));
  const unmetPct = Math.max(0, Math.round((100 - optSummary.servedPct) * 10) / 10);
  const forecast = modelForecast || {};

  const rowsByRouteWindow = Object.fromEntries(
    rows.map((row) => [`${row.route}|${row.timeWindow}`, row]),
  );

  const pivotRows = inputs.routes.map((route) => ({
    route: route.route,
    routeName: route.routeName,
    routeCategory: route.routeCategory,
  }));

  const pivotColumns = [
    {
      key: 'route',
      header: 'Route',
      render: (row) => (
        <div>
          <Badge tone="info">{row.route}</Badge>
          <p className="mt-1 whitespace-nowrap text-xs text-slate-500">{row.routeName}</p>
        </div>
      ),
    },
    ...windows.map((window) => ({
      key: window.id,
      header: `${window.label} · ${window.start}–${window.end}`,
      align: 'right',
      render: (row) => {
        const cell = rowsByRouteWindow[`${row.route}|${window.id}`];
        if (!cell) return '—';
        return (
          <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
            <span className="text-slate-500">{cell.baseline.buses}</span>
            <span className="text-slate-300">→</span>
            <span className="font-semibold text-slate-900">{cell.optimized.buses}</span>
            <DiffBadge value={cell.difference.buses} />
          </div>
        );
      },
    })),
  ];

  const windowChartData = comparison.byWindow.map((item) => ({
    name: WINDOW_SHORT[item.timeWindow] || item.timeWindow,
    label: `${item.label} (${item.start}–${item.end})`,
    Baseline: item.buses.baseline,
    Optimized: item.buses.optimized,
  }));

  const unservedChartData = comparison.byWindow.map((item) => ({
    name: WINDOW_SHORT[item.timeWindow] || item.timeWindow,
    label: `${item.label} (${item.start}–${item.end})`,
    Baseline: item.unservedPassengers.baseline,
    Optimized: item.unservedPassengers.optimized,
  }));

  const routeChartData = rows
    .filter((row) => row.timeWindow === chartWindow)
    .map((row) => ({
      route: row.route,
      routeName: row.routeName,
      Baseline: row.baseline.buses,
      Optimized: row.optimized.buses,
      demand: row.predictedDemand,
      unserved: row.optimized.unservedPassengers,
    }));

  const filteredRows = rows
    .filter((row) => windowFilter === 'all' || row.timeWindow === windowFilter)
    .sort(
      (a, b) =>
        a.route.localeCompare(b.route) ||
        (windowOrder[a.timeWindow] ?? 0) - (windowOrder[b.timeWindow] ?? 0),
    );

  const detailColumns = [
    {
      key: 'route',
      header: 'Route',
      render: (row) => <Badge tone="info">{row.route}</Badge>,
    },
    {
      key: 'timeWindow',
      header: 'Time window',
      render: (row) => (
        <div className="whitespace-nowrap">
          <p className="font-medium text-slate-800">{row.timeWindowLabel}</p>
          <p className="text-xs text-slate-400">
            {row.windowStart}–{row.windowEnd}
          </p>
          {!row.optimized.meetsMinimumService && (
            <Badge tone="danger" className="mt-1">
              Below min {row.minRequiredBuses}
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: 'predictedDemand',
      header: 'Predicted demand',
      align: 'right',
      render: (row) => formatNumber(row.predictedDemand),
    },
    {
      key: 'buses',
      header: 'Buses (base → opt)',
      align: 'right',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-medium">
            {row.baseline.buses} →{' '}
            <span className="font-semibold text-slate-900">{row.optimized.buses}</span>
          </p>
          <p className="text-xs text-slate-400">
            {row.oneWayTripsPerBus} trips/bus · min {row.minRequiredBuses}
          </p>
        </div>
      ),
    },
    {
      key: 'capacity',
      header: 'Capacity (base → opt)',
      align: 'right',
      render: (row) => (
        <span className="whitespace-nowrap">
          {pair(row.baseline.capacity, row.optimized.capacity)}
        </span>
      ),
    },
    {
      key: 'unserved',
      header: 'Unserved (base → opt)',
      align: 'right',
      render: (row) => (
        <span
          className={`whitespace-nowrap ${
            row.optimized.unservedPassengers > 0
              ? 'font-semibold text-rose-600'
              : 'text-emerald-600'
          }`}
        >
          {formatNumber(row.baseline.unservedPassengers)} →{' '}
          {formatNumber(row.optimized.unservedPassengers)}
        </span>
      ),
    },
    {
      key: 'utilization',
      header: 'Utilization (base → opt)',
      align: 'right',
      render: (row) => (
        <span className="whitespace-nowrap">
          {pair(row.baseline.vehicleUtilizationPct, row.optimized.vehicleUtilizationPct, fmtPct)}
        </span>
      ),
    },
    {
      key: 'frequency',
      header: 'Frequency (base → opt)',
      align: 'right',
      render: (row) => (
        <span className="whitespace-nowrap">
          {pair(row.baseline.frequencyPerHour, row.optimized.frequencyPerHour, fmtFreq)}
        </span>
      ),
    },
    {
      key: 'wait',
      header: 'Est. wait (base → opt)',
      align: 'right',
      render: (row) => (
        <span className="whitespace-nowrap">
          {pair(row.baseline.waitMinutes, row.optimized.waitMinutes, fmtWait)}
        </span>
      ),
    },
    {
      key: 'change',
      header: 'Change',
      align: 'right',
      render: (row) => <DiffBadge value={row.difference.buses} />,
    },
  ];

  // Map: route colour shows the total bus-window assignment change for that route.
  const routeTotals = inputs.routes.map((route) => {
    const routeRows = rows.filter((row) => row.route === route.route);
    const baselineTotal = routeRows.reduce((sum, row) => sum + row.baseline.buses, 0);
    const optimizedTotal = routeRows.reduce((sum, row) => sum + row.optimized.buses, 0);
    return { ...route, baselineTotal, optimizedTotal, diff: optimizedTotal - baselineTotal };
  });
  const mapColors = Object.fromEntries(
    routeTotals.map((item) => [
      item.route,
      item.diff > 0 ? '#0d9488' : item.diff < 0 ? '#f59e0b' : '#2563eb',
    ]),
  );
  const mapInfo = Object.fromEntries(
    routeTotals.map((item) => [
      item.route,
      `${item.route} · ${item.routeName} — ${item.optimizedTotal} bus-window assignments recommended (baseline ${item.baselineTotal}, ${signed(item.diff)})`,
    ]),
  );

  return (
    <div className="space-y-6">
      {header}

      {error && (
        <Notice tone="warning" icon={AlertTriangle}>
          Recalculate failed: {error}. Showing the previous result.
        </Notice>
      )}

      <Notice tone="warning" icon={AlertTriangle}>
        <strong>Synthetic data.</strong> Predicted demand comes from the saved
        RandomForestRegressor trained on simulated demand history. The allocation results
        are estimates from that simulated data, not real-world performance.
      </Notice>

      <Notice tone="info">
        <strong>Planning recommendation only.</strong> The optimizer calculates a suggested
        allocation from the stored data and writes recommended values to the database. It
        does not dispatch buses or change real transport schedules. Baseline buses in
        allocations.current_buses are never changed.
      </Notice>

      {optSummary.unservedPassengers > 0 ? (
        <Notice tone="warning" icon={AlertTriangle}>
          <strong>Unmet demand:</strong> {formatNumber(optSummary.unservedPassengers)}{' '}
          passengers ({unmetPct}% of predicted demand) cannot be served with this plan. In
          the busiest window, {optSummary.peakBusesUsed} of {inputs.availableFleet}{' '}
          available buses give {formatNumber(optSummary.capacity)} passenger-trip capacity
          against {formatNumber(optSummary.predictedDemand)} predicted passengers.
        </Notice>
      ) : (
        <Notice tone="success" icon={CheckCircle2}>
          All predicted passenger demand is covered by the optimized allocation.
        </Notice>
      )}

      {!optimizer.minimumServiceFeasible && (
        <Notice tone="danger" icon={AlertTriangle}>
          The available fleet is too small to meet the minimum service requirement on every
          route. Sum of minimum buses per window: {optimizer.minimumRequiredPerWindow}.
          Reported minimum-service shortfall: {optimizer.minimumShortfallTotal} bus
          assignments.
        </Notice>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Shuffle}
          label="Total fleet usage"
          value={`${optSummary.peakBusesUsed} / ${inputs.availableFleet}`}
          hint={`Buses in the busiest window · baseline used ${baseSummary.peakBusesUsed}`}
          tone="blue"
        />
        <StatCard
          icon={Bus}
          label="Remaining available buses"
          value={optSummary.remainingAvailableBuses}
          hint={`Spare in the busiest window · baseline had ${baseSummary.remainingAvailableBuses} spare`}
          tone="teal"
        />
        <StatCard
          icon={Gauge}
          label="Capacity utilization"
          value={fmtPct(optSummary.capacityUtilizationPct)}
          hint={`Baseline ${fmtPct(baseSummary.capacityUtilizationPct)} · served ÷ available capacity`}
          tone="indigo"
          trend={{
            text: signed(metrics.capacityUtilizationPct.change, 1, ' pts'),
            positive: metrics.capacityUtilizationPct.change >= 0,
          }}
        />
        <StatCard
          icon={Users}
          label="Unserved passengers (estimated)"
          value={formatNumber(optSummary.unservedPassengers)}
          hint={`Served ${fmtPct(optSummary.servedPct)} of ${formatNumber(optSummary.predictedDemand)} predicted · baseline ${formatNumber(baseSummary.unservedPassengers)} unserved`}
          tone="amber"
          trend={{
            text: `${signed(metrics.unservedPassengers.change)} vs baseline`,
            positive: metrics.unservedPassengers.change <= 0,
          }}
        />
      </div>

      <Card
        title="Baseline vs optimized comparison"
        subtitle="Both plans use the same predicted demand, bus seats, route travel times and time windows. Only the bus allocation changes."
        badge={<Badge tone="teal">PuLP CBC · {optimizer.status}</Badge>}
      >
        <p className="mb-4 text-xs text-slate-500">
          Scenario: {forecast.dayOfWeek || inputs.dayOfWeek}, {forecast.forecastDate || 'forecast date'}
          {forecast.specialEvent ? ' · special event' : ' · normal day'} · baseline source:{' '}
          {inputs.baselineSource}
        </p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            icon={Shuffle}
            label="Buses assigned (route-windows)"
            value={pair(metrics.busesAssignedTotal.baseline, metrics.busesAssignedTotal.optimized)}
            hint={`Change ${signed(metrics.busesAssignedTotal.change)} · ${comparison.routesChanged} of ${inputs.routes.length} routes change in at least one window`}
            tone="blue"
          />
          <StatCard
            icon={Bus}
            label="Peak buses used"
            value={pair(metrics.peakBusesUsed.baseline, metrics.peakBusesUsed.optimized)}
            hint={`of ${inputs.availableFleet} available buses (${inputs.unavailableBuses} unavailable are never allocated)`}
            tone="teal"
          />
          <StatCard
            icon={Users}
            label="Passengers served (estimated)"
            value={pair(
              metrics.passengersServed.baseline,
              metrics.passengersServed.optimized,
              formatNumber,
            )}
            hint={`Change ${signed(metrics.passengersServed.change)} · total demand ${formatNumber(optSummary.predictedDemand)}`}
            tone="indigo"
            trend={{
              text: signed(metrics.passengersServed.change),
              positive: metrics.passengersServed.change >= 0,
            }}
          />
          <StatCard
            icon={AlertTriangle}
            label="Unserved passengers (unmet demand)"
            value={pair(
              metrics.unservedPassengers.baseline,
              metrics.unservedPassengers.optimized,
              formatNumber,
            )}
            hint={
              optSummary.unservedPassengers > 0
                ? `${formatNumber(optSummary.unservedPassengers)} passengers remain unserved after optimization`
                : 'All predicted demand is served after optimization'
            }
            tone="amber"
            trend={{
              text: `${signed(metrics.unservedPassengers.change)} vs baseline`,
              positive: metrics.unservedPassengers.change <= 0,
            }}
          />
          <StatCard
            icon={Gauge}
            label="Capacity utilization"
            value={pair(
              metrics.capacityUtilizationPct.baseline,
              metrics.capacityUtilizationPct.optimized,
              fmtPct,
            )}
            hint={`Capacity ${formatNumber(metrics.capacity.baseline)} → ${formatNumber(metrics.capacity.optimized)} passenger trips`}
            tone="blue"
            trend={{
              text: signed(metrics.capacityUtilizationPct.change, 1, ' pts'),
              positive: metrics.capacityUtilizationPct.change >= 0,
            }}
          />
          <StatCard
            icon={Clock}
            label="Estimated average wait"
            value={pair(
              metrics.averageWaitMinutes.baseline,
              metrics.averageWaitMinutes.optimized,
              fmtWait,
            )}
            hint="Demand-weighted half-headway estimate"
            tone="teal"
            trend={{
              text: signed(metrics.averageWaitMinutes.change, 1, ' min'),
              positive: metrics.averageWaitMinutes.change <= 0,
            }}
          />
        </div>
        <p className="mt-4 text-xs leading-relaxed text-slate-400">
          Buses assigned counts each route × time-window allocation, so the same bus can be
          counted in different windows. Peak buses used is the largest number assigned in
          any single window and cannot exceed the {inputs.availableFleet} available buses.
          Wait is estimated as half the headway (headway = round-trip minutes ÷ buses on
          the route), assuming regular service and random passenger arrivals. Actual
          waiting time also depends on traffic, bunching and service reliability.
        </p>
      </Card>

      <Card
        title="Total fleet usage by time window"
        subtitle={`Busy windows use more of the ${inputs.availableFleet} available buses. Remaining buses are spare in that window.`}
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {comparison.byWindow.map((item) => (
            <div
              key={item.timeWindow}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{item.label}</p>
                  <p className="text-xs text-slate-500">
                    {item.start}–{item.end}
                  </p>
                </div>
                <WindowBadge value={item.buses.change} />
              </div>
              <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                {item.buses.optimized}{' '}
                <span className="text-sm font-medium text-slate-500">
                  / {inputs.availableFleet} buses
                </span>
              </p>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-teal-500"
                  style={{
                    width: `${Math.min(100, Math.max(0, item.fleetUtilizationPct.optimized))}%`,
                  }}
                />
              </div>
              <dl className="mt-3 space-y-1.5 text-xs text-slate-500">
                <div className="flex justify-between gap-2">
                  <dt>Baseline buses</dt>
                  <dd className="font-medium text-slate-700">
                    {item.buses.baseline} → {item.buses.optimized}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Remaining available</dt>
                  <dd className="font-medium text-slate-700">
                    {item.remainingAvailableBuses.optimized} (baseline{' '}
                    {item.remainingAvailableBuses.baseline})
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Capacity utilization</dt>
                  <dd className="font-medium text-slate-700">
                    {fmtPct(item.capacityUtilizationPct.optimized)} (baseline{' '}
                    {fmtPct(item.capacityUtilizationPct.baseline)})
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Unserved passengers</dt>
                  <dd className="font-medium text-slate-700">
                    {formatNumber(item.unservedPassengers.baseline)} →{' '}
                    <span
                      className={
                        item.unservedPassengers.optimized > 0
                          ? 'text-rose-600'
                          : 'text-emerald-600'
                      }
                    >
                      {formatNumber(item.unservedPassengers.optimized)}
                    </span>
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Estimated wait</dt>
                  <dd className="font-medium text-slate-700">
                    {pair(
                      item.averageWaitMinutes.baseline,
                      item.averageWaitMinutes.optimized,
                      fmtWait,
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="Buses by time window — baseline vs optimized"
          subtitle="Buses assigned to all routes in each window"
        >
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={windowChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={{ stroke: '#e2e8f0' }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  width={40}
                />
                <Tooltip
                  formatter={(value, name) => [value, name]}
                  labelFormatter={(label, payload) => payload?.[0]?.payload?.label || label}
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
                <Bar dataKey="Baseline" fill="#2563eb" radius={[4, 4, 0, 0]} barSize={22} />
                <Bar dataKey="Optimized" fill="#14b8a6" radius={[4, 4, 0, 0]} barSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Available fleet: {inputs.availableFleet} buses in every window. Baseline buses
            come from the fixed current allocation; optimized buses come from PuLP.
          </p>
        </Card>

        <Card
          title="Unserved passengers by time window"
          subtitle="Estimated unmet demand before and after optimization"
        >
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={unservedChartData}
                margin={{ top: 8, right: 12, left: -4, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={{ stroke: '#e2e8f0' }}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(value) => formatNumber(value)}
                  width={56}
                />
                <Tooltip
                  formatter={(value, name) => [formatNumber(value), `${name} unserved passengers`]}
                  labelFormatter={(label, payload) => payload?.[0]?.payload?.label || label}
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
                <Bar dataKey="Baseline" fill="#f59e0b" radius={[4, 4, 0, 0]} barSize={22} />
                <Bar dataKey="Optimized" fill="#14b8a6" radius={[4, 4, 0, 0]} barSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Unserved passengers = max(0, predicted demand − capacity). Bars above zero show
            unmet demand that remains even after optimization.
          </p>
        </Card>
      </div>

      <Card
        title="Route-by-time allocation table"
        subtitle="Each cell shows baseline buses → recommended buses (change). Baseline is the fixed current allocation stored in SQLite."
        action={
          <div className="flex flex-wrap gap-1.5">
            {windows.map((window) => (
              <button
                key={window.id}
                type="button"
                onClick={() => setChartWindow(window.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  chartWindow === window.id
                    ? 'bg-brand-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {WINDOW_SHORT[window.id] || window.label}
              </button>
            ))}
          </div>
        }
        padded={false}
      >
        <DataTable columns={pivotColumns} rows={pivotRows} keyField="route" />
        <div className="border-t border-slate-100 px-5 py-3 text-xs leading-relaxed text-slate-400">
          <p>
            Total buses per window (baseline → optimized):{' '}
            {comparison.byWindow
              .map(
                (item) =>
                  `${WINDOW_SHORT[item.timeWindow] || item.label} ${item.buses.baseline} → ${item.buses.optimized} of ${inputs.availableFleet}`,
              )
              .join(' · ')}
            .
          </p>
          <p className="mt-1">
            Recommended buses come from GET /api/allocation and are saved in
            allocations.recommended_* columns. Baseline columns in allocations.current_buses
            are not changed. The window selector above changes the route chart below.
          </p>
        </div>
      </Card>

      <Card
        title={`Route-level comparison — ${
          windows.find((window) => window.id === chartWindow)?.label || chartWindow
        }`}
        subtitle="Baseline vs optimized buses for each route in the selected time window"
        action={
          <select
            aria-label="Select time window for the route chart"
            value={chartWindow}
            onChange={(event) => setChartWindow(event.target.value)}
            className="input-field w-auto min-w-[190px] text-xs"
          >
            {windows.map((window) => (
              <option key={window.id} value={window.id}>
                {window.label} ({window.start}–{window.end})
              </option>
            ))}
          </select>
        }
      >
        <div className="h-[420px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={routeChartData}
              layout="vertical"
              margin={{ top: 4, right: 24, left: 12, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis
                type="number"
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={{ stroke: '#e2e8f0' }}
              />
              <YAxis
                type="category"
                dataKey="route"
                width={52}
                tick={{ fontSize: 11, fill: '#475569' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                formatter={(value, name, item) => [
                  value,
                  `${name} buses (demand ${formatNumber(item?.payload?.demand)}, unserved ${formatNumber(item?.payload?.unserved)})`,
                ]}
                contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
              <Bar dataKey="Baseline" fill="#2563eb" radius={[0, 4, 4, 0]} barSize={10} />
              <Bar dataKey="Optimized" fill="#14b8a6" radius={[0, 4, 4, 0]} barSize={10} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Each route has its own round-trip time. A long route completes fewer trips per bus
          in a window, so one bus adds less capacity than on a short route. PuLP puts buses
          where each bus removes the most unserved demand while respecting minimum service
          where feasible.
        </p>
      </Card>

      <Card
        title="Route × time window performance"
        subtitle="Buses, capacity, unserved passengers, vehicle utilization, service frequency and estimated waiting time"
        action={
          <select
            aria-label="Filter route-window table by time window"
            value={windowFilter}
            onChange={(event) => setWindowFilter(event.target.value)}
            className="input-field w-auto min-w-[190px] text-xs"
          >
            <option value="all">All time windows ({rows.length} rows)</option>
            {windows.map((window) => (
              <option key={window.id} value={window.id}>
                {window.label} ({window.start}–{window.end})
              </option>
            ))}
          </select>
        }
        padded={false}
      >
        <DataTable
          columns={detailColumns}
          rows={filteredRows}
          keyField="key"
          maxHeightClass="max-h-[560px]"
          emptyText="No route-window rows match this filter."
        />
        <div className="border-t border-slate-100 px-5 py-3 text-xs leading-relaxed text-slate-400">
          <p>
            Capacity = buses × one-way trips per bus × {inputs.busCapacity} seats. One-way
            trips per bus = 2 × floor(window minutes ÷ round-trip minutes), where round-trip
            time = 2 × route travel time + 8 min turnaround. Frequency = buses × one-way
            trips per bus ÷ window hours (one-way trips per hour). Vehicle utilization =
            passengers served ÷ capacity × 100.
          </p>
          <p className="mt-1">
            Waiting time is estimated as half the headway, where headway = round-trip
            minutes ÷ buses on the route. This assumes regular service and random passenger
            arrivals. Actual waiting time also depends on passenger arrival patterns,
            traffic, bunching and service reliability.
          </p>
        </div>
      </Card>

      <Card
        title="Why each route received its recommended allocation"
        subtitle="Backend explanation for every route, window by window"
        badge={<Badge tone="neutral">{explanations.length} routes</Badge>}
      >
        <div className="grid gap-3 md:grid-cols-2">
          {explanations.map((item) => (
            <div
              key={item.route}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="info">{item.route}</Badge>
                <span className="text-sm font-semibold text-slate-800">{item.routeName}</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.text}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title="Allocation map — change by route"
        subtitle="Route colour shows the total bus-window assignment change (recommended minus baseline). Hover a route for details."
        padded={false}
        bodyClassName="p-3"
      >
        <MapView
          routes={routes}
          stopsById={stopsById}
          routeColorById={mapColors}
          routeInfoById={mapInfo}
          heightClass="h-[380px]"
        />
        <div className="flex flex-wrap items-center gap-4 px-2 pb-1 pt-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-teal-600" /> More bus-window assignments
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-brand-600" /> No change
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Fewer bus-window assignments
          </span>
          <span className="text-slate-400">
            Map: OpenStreetMap · allocation values from live backend result
          </span>
        </div>
      </Card>

      <Card
        title="Model inputs, constraints and assumptions"
        subtitle={`${optimizer.name} · solver status: ${optimizer.status} · objective value ${optimizer.objectiveValue}`}
        badge={<Badge tone="warning">Synthetic data · planning estimates</Badge>}
      >
        <div className="grid gap-6 lg:grid-cols-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">Inputs used</h3>
            <dl className="mt-3 space-y-2 rounded-xl border border-slate-100 bg-slate-50/50 p-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Forecast day</dt>
                <dd className="text-right font-semibold text-slate-800">
                  {forecast.dayOfWeek || '—'} · {forecast.forecastDate || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Predicted demand</dt>
                <dd className="text-right font-semibold text-slate-800">
                  {formatNumber(optSummary.predictedDemand)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Available buses</dt>
                <dd className="text-right font-semibold text-slate-800">
                  {inputs.availableFleet} of {inputs.totalBuses}
                  <span className="block text-xs font-normal text-slate-500">
                    {inputs.unavailableBuses} unavailable / maintenance
                  </span>
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Bus passenger capacity</dt>
                <dd className="text-right font-semibold text-slate-800">
                  {inputs.busCapacity} seats
                  <span className="block max-w-[210px] text-xs font-normal text-slate-500">
                    {inputs.busCapacitySource}
                  </span>
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Minimum buses / window</dt>
                <dd className="text-right font-semibold text-slate-800">
                  {inputs.minimumRequiredBusesPerWindow}
                  <span className="block text-xs font-normal text-slate-500">
                    sum of route minimums
                  </span>
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Baseline source</dt>
                <dd className="max-w-[220px] text-right text-xs font-medium text-slate-700">
                  {inputs.baselineSource}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Demand source</dt>
                <dd className="max-w-[220px] text-right text-xs font-medium text-slate-700">
                  {inputs.demandSource}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Generated</dt>
                <dd className="text-right text-xs font-medium text-slate-700">
                  {formatDateTime(allocation.generatedAt)}
                </dd>
              </div>
            </dl>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-800">Constraints enforced by PuLP</h3>
            <ul className="mt-3 space-y-2 rounded-xl border border-slate-100 bg-slate-50/50 p-4 text-sm leading-relaxed text-slate-600">
              {allocation.constraints.map((item, index) => (
                <li key={index} className="flex gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-800">Assumptions</h3>
            <ul className="mt-3 space-y-2 rounded-xl border border-slate-100 bg-slate-50/50 p-4 text-sm leading-relaxed text-slate-600">
              {allocation.assumptions.map((item, index) => (
                <li key={index} className="flex gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-slate-400">{allocation.note}</p>
      </Card>
    </div>
  );
}
