import { useEffect, useState } from 'react';
import { AlertTriangle, BarChart3, Bus, CheckCircle2, Clock, Download, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Badge from '../../components/Badge';
import Card from '../../components/Card';
import DataTable from '../../components/DataTable';
import Notice from '../../components/Notice';
import PageHeader from '../../components/PageHeader';
import StatCard from '../../components/StatCard';
import { apiRequest } from '../../lib/api';
import { downloadCsv } from '../../lib/csv';
import { formatNumber } from '../../lib/format';

export default function Reports() {
  const [evaluation, setEvaluation] = useState(null);
  const [allocation, setAllocation] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [scenarios, setScenarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest('/demand/evaluation'),
      apiRequest('/allocation'),
      apiRequest('/complaints'),
      apiRequest('/scenarios'),
    ])
      .then(([evaluationData, allocationData, complaintData, scenarioData]) => {
        if (!active) return;
        setEvaluation(evaluationData);
        setAllocation(allocationData);
        setComplaints(complaintData.complaints || []);
        setScenarios(scenarioData.scenarios || []);
        setError(null);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Cannot reach the backend.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const baseline = allocation?.baseline?.summary || {};
  const optimized = allocation?.optimized?.summary || {};
  const comparison = allocation?.comparison || {};
  const metrics = comparison.metrics || {};
  const routeRows = allocation?.rows || [];
  const complaintCounts = complaints.reduce((counts, item) => {
    counts[item.category] = (counts[item.category] || 0) + 1;
    return counts;
  }, {});

  const routeAllocationData = routeRows
    .filter((row) => row.timeWindow === 'morning')
    .map((row) => ({
      route: row.route,
      baseline: row.baseline.buses,
      optimized: row.optimized.buses,
    }));

  function handleAllocationCsv() {
    const rows = [
      ['Route', 'Time window', 'Baseline buses', 'Optimized buses', 'Predicted demand', 'Baseline unserved', 'Optimized unserved'],
      ...routeRows.map((row) => [
        row.route,
        row.timeWindow,
        row.baseline.buses,
        row.optimized.buses,
        row.predictedDemand,
        row.baseline.unservedPassengers,
        row.optimized.unservedPassengers,
      ]),
    ];
    downloadCsv('allocation-report.csv', rows);
  }

  if (error && !allocation) {
    return (
      <div className="space-y-6">
        <PageHeader title="Reports & Analytics" description="Backend reports." badge={<Badge tone="info">Live backend data</Badge>} />
        <Notice tone="danger">{error} Start the Flask backend.</Notice>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Demand, allocation, fleet, disruption and complaint results from the backend."
        badge={<Badge tone="info">Live backend data</Badge>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Bus} label="Total allocated buses (baseline)" value={baseline.busesAssignedTotal ?? '—'} hint="Current fixed allocation" tone="indigo" />
        <StatCard icon={Bus} label="Total allocated buses (optimized)" value={optimized.busesAssignedTotal ?? '—'} hint="PuLP result" tone="teal" />
        <StatCard icon={Clock} label="Average waiting time" value={optimized.averageWaitMinutes ? `${optimized.averageWaitMinutes} min` : '—'} hint={`Baseline ${baseline.averageWaitMinutes ?? '—'} min`} tone="amber" />
        <StatCard icon={Users} label="Unserved passengers" value={formatNumber(optimized.unservedPassengers ?? 0)} hint={`Baseline ${formatNumber(baseline.unservedPassengers ?? 0)}`} tone="rose" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Demand forecasting performance" subtitle="Held-out test results from the saved model">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg bg-slate-50 px-3 py-2"><dt className="text-slate-500">MAE</dt><dd className="font-semibold text-slate-900">{evaluation?.metrics?.mae ?? '—'}</dd></div>
            <div className="rounded-lg bg-slate-50 px-3 py-2"><dt className="text-slate-500">RMSE</dt><dd className="font-semibold text-slate-900">{evaluation?.metrics?.rmse ?? '—'}</dd></div>
            <div className="rounded-lg bg-slate-50 px-3 py-2"><dt className="text-slate-500">MAPE</dt><dd className="font-semibold text-slate-900">{evaluation?.metrics?.mapePct ?? '—'}%</dd></div>
            <div className="rounded-lg bg-slate-50 px-3 py-2"><dt className="text-slate-500">Test rows</dt><dd className="font-semibold text-slate-900">{evaluation?.dataset?.testRows ?? '—'}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-slate-400">{evaluation?.evaluation_note || evaluation?.note || 'Synthetic data only.'}</p>
        </Card>

        <Card title="Baseline versus optimized" subtitle="Same demand and operational assumptions">
          <ul className="space-y-2 text-sm">
            <li className="flex justify-between"><span className="text-slate-500">Passenger capacity</span><span className="font-semibold">{formatNumber(baseline.capacity ?? 0)} → {formatNumber(optimized.capacity ?? 0)}</span></li>
            <li className="flex justify-between"><span className="text-slate-500">Passengers served</span><span className="font-semibold">{formatNumber(baseline.passengersServed ?? 0)} → {formatNumber(optimized.passengersServed ?? 0)}</span></li>
            <li className="flex justify-between"><span className="text-slate-500">Capacity utilization</span><span className="font-semibold">{baseline.capacityUtilizationPct ?? '—'}% → {optimized.capacityUtilizationPct ?? '—'}%</span></li>
            <li className="flex justify-between"><span className="text-slate-500">Fleet utilization</span><span className="font-semibold">{baseline.fleetUtilizationPct ?? '—'}% → {optimized.fleetUtilizationPct ?? '—'}%</span></li>
            <li className="flex justify-between"><span className="text-slate-500">Unserved passengers change</span><span className="font-semibold">{metrics.unservedPassengers?.change ?? '—'}</span></li>
            <li className="flex justify-between"><span className="text-slate-500">Waiting time change</span><span className="font-semibold">{metrics.averageWaitMinutes?.change ?? '—'} min</span></li>
          </ul>
        </Card>
      </div>

      <Card title="Route-wise allocation (morning)" subtitle="Baseline versus optimized buses">
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={routeAllocationData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="route" tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={{ stroke: '#e2e8f0' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} width={44} />
              <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }} />
              <Bar dataKey="baseline" fill="#94a3b8" name="Baseline" radius={[4, 4, 0, 0]} barSize={16} />
              <Bar dataKey="optimized" fill="#2563eb" name="Optimized" radius={[4, 4, 0, 0]} barSize={16} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Complaint classification results" subtitle="Counts by predicted or corrected category" padded={false}>
          <DataTable
            columns={[
              { key: 'category', header: 'Category', render: (row) => <span className="font-medium text-slate-800">{row.category}</span> },
              { key: 'count', header: 'Count', align: 'right', render: (row) => <span className="font-semibold text-slate-900">{row.count}</span> },
            ]}
            rows={Object.entries(complaintCounts).map(([category, count]) => ({ category, count }))}
            keyField="category"
            emptyText="No complaints yet."
          />
          <p className="px-5 py-3 text-xs text-slate-400">Model evaluation: {evaluation?.metrics?.accuracy ? `${Math.round(evaluation.metrics.accuracy * 100)}% accuracy on simulated test data` : 'available from /api/complaints/model-evaluation'}.</p>
        </Card>

        <Card title="Disruption scenario results" subtitle="Saved scenarios" padded={false}>
          <DataTable
            columns={[
              { key: 'name', header: 'Scenario', render: (row) => <span className="font-medium text-slate-800">{row.name}</span> },
              { key: 'type', header: 'Type', render: (row) => <Badge tone="info">{row.scenarioType || 'scenario'}</Badge> },
              { key: 'fleet', header: 'Fleet', align: 'right', render: (row) => row.availableFleet },
            ]}
            rows={scenarios.slice(0, 8)}
            keyField="id"
            emptyText="No scenarios saved yet."
          />
        </Card>
      </div>

      <Card title="Download reports" subtitle="CSV from backend allocation results" action={<BarChart3 className="h-5 w-5 text-brand-500" />}>
        <div className="flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={handleAllocationCsv} className="btn-secondary">
            <Download className="h-4 w-4" />
            Allocation CSV
          </button>
        </div>
        <p className="mt-3 text-xs text-slate-400">Values come from the backend allocation model. All data is simulated.</p>
      </Card>

      {loading && <p className="text-sm text-slate-500">Loading reports…</p>}
    </div>
  );
}
