// Admin complaint manager. Complaints come from the SQLite database via the
// Flask API. Admins can filter, search and change the status of a complaint.

import { CheckCircle2, Clock, MessageSquare, RefreshCw, Search } from 'lucide-react';
import Badge, {
  COMPLAINT_STATUS_TONE,
  PRIORITY_TONE,
} from '../../components/Badge';
import Card from '../../components/Card';
import DataTable from '../../components/DataTable';
import Notice from '../../components/Notice';
import PageHeader from '../../components/PageHeader';
import StatCard from '../../components/StatCard';
import { useEffect, useMemo, useState } from 'react';
import useComplaints from '../../hooks/useComplaints';
import { apiRequest } from '../../lib/api';
import { COMPLAINT_CATEGORIES, COMPLAINT_STATUSES } from '../../data/sampleData';
import { complaintCode, formatDateTime } from '../../lib/format';

export default function Complaints() {
  const { complaints, loading, error, reload, updateStatus } = useComplaints();
  const [statusFilter, setStatusFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [routeFilter, setRouteFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [routes, setRoutes] = useState([]);

  useEffect(() => {
    apiRequest('/routes')
      .then((data) => setRoutes(data.routes || []))
      .catch(() => setRoutes([]));
  }, []);

  const counts = useMemo(
    () => ({
      All: complaints.length,
      Open: complaints.filter((item) => item.status === 'Open').length,
      'In Progress': complaints.filter((item) => item.status === 'In Progress').length,
      Resolved: complaints.filter((item) => item.status === 'Resolved').length,
    }),
    [complaints],
  );

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return complaints.filter((item) => {
      if (statusFilter !== 'All' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'All' && item.category !== categoryFilter) return false;
      if (routeFilter !== 'All' && item.route !== routeFilter) return false;
      if (!search) return true;
      return [item.passenger, item.route, item.stop, item.category, item.message]
        .join(' ')
        .toLowerCase()
        .includes(search);
    });
  }, [complaints, statusFilter, categoryFilter, routeFilter, query]);

  async function handleStatusChange(id, status) {
    setBusyId(id);
    await updateStatus(id, status);
    setBusyId(null);
  }

  async function handleCategoryChange(id, category) {
    setBusyId(id);
    try {
      const data = await apiRequest(`/complaints/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ category }),
      });
      // Replace the corrected complaint in the local list.
      // eslint-disable-next-line no-console
    } catch {
      // Ignore and reload below.
    }
    await reload();
    setBusyId(null);
  }

  const categoryCounts = useMemo(() => {
    const counts = {};
    for (const item of complaints) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [complaints]);

  const columns = [
    {
      key: 'id',
      header: 'Ref',
      render: (row) => <span className="text-xs font-semibold text-slate-400">{complaintCode(row.id)}</span>,
    },
    {
      key: 'passenger',
      header: 'Passenger',
      render: (row) => <span className="whitespace-nowrap font-medium text-slate-800">{row.passenger}</span>,
    },
    {
      key: 'route',
      header: 'Route & stop',
      render: (row) => (
        <div>
          {row.route ? <Badge tone="info">{row.route}</Badge> : <span className="text-slate-400">—</span>}
          {row.stop && <p className="mt-1 text-xs text-slate-500">{row.stop}</p>}
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (row) => (
        <div className="space-y-1">
          <select
            value={row.category}
            disabled={busyId === row.id}
            onChange={(event) => handleCategoryChange(row.id, event.target.value)}
            className="input-field py-1 text-xs"
            aria-label="Correct complaint category"
          >
            {COMPLAINT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
          {row.categoryCorrected && (
            <p className="text-[10px] text-slate-400">Manually corrected</p>
          )}
        </div>
      ),
    },
    {
      key: 'predictedCategory',
      header: 'AI prediction',
      render: (row) => (
        <div className="space-y-1">
          <span className="whitespace-nowrap text-slate-600">
            {row.predictedCategory || '—'}
          </span>
          {row.predictionConfidence !== null && row.predictionConfidence !== undefined && (
            <p className="text-[10px] text-slate-400">
              {Math.round(row.predictionConfidence * 100)}% confidence
            </p>
          )}
          {row.needsReview && (
            <Badge tone="warning">Review</Badge>
          )}
        </div>
      ),
    },
    {
      key: 'message',
      header: 'Message',
      cellClassName: 'max-w-[280px]',
      render: (row) => (
        <p className="truncate text-slate-600" title={row.message}>
          {row.message}
        </p>
      ),
    },
    {
      key: 'priority',
      header: 'Priority',
      render: (row) => (
        <Badge tone={PRIORITY_TONE[row.priority] || 'neutral'}>{row.priority || 'Medium'}</Badge>
      ),
    },
    {
      key: 'createdAt',
      header: 'Received',
      render: (row) => <span className="whitespace-nowrap text-slate-500">{formatDateTime(row.createdAt)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge tone={COMPLAINT_STATUS_TONE[row.status] || 'neutral'} dot>
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'action',
      header: '',
      align: 'right',
      render: (row) => (
        <button
          type="button"
          disabled={busyId === row.id}
          onClick={() =>
            handleStatusChange(row.id, row.status === 'Resolved' ? 'Open' : 'Resolved')
          }
          className="whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busyId === row.id
            ? 'Saving…'
            : row.status === 'Resolved'
              ? 'Reopen'
              : 'Mark resolved'}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Passenger Complaints"
        description="Review complaints sent from the Passenger Portal. Change the status after the depot team acts on them."
        badge={<Badge tone="info">Stored in SQLite</Badge>}
        actions={
          <button type="button" onClick={reload} disabled={loading} className="btn-secondary">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {error && <Notice tone="warning">{error}</Notice>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={MessageSquare} label="Total complaints" value={counts.All} hint="All records" tone="blue" />
        <StatCard icon={Clock} label="Open" value={counts.Open} hint="Need a reply" tone="rose" />
        <StatCard icon={Clock} label="In progress" value={counts['In Progress']} hint="With the depot team" tone="amber" />
        <StatCard icon={CheckCircle2} label="Resolved" value={counts.Resolved} hint="Closed" tone="teal" />
      </div>

      <Card title="Most common complaint categories" subtitle="Counts from saved complaints">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {categoryCounts.length === 0 && (
            <p className="text-sm text-slate-500">No complaints yet.</p>
          )}
          {categoryCounts.map(([category, count]) => (
            <div key={category} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
              <span className="text-sm text-slate-700">{category}</span>
              <Badge tone="info">{count}</Badge>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title="Complaint list"
        subtitle={`Showing ${filtered.length} of ${complaints.length} complaints`}
        padded={false}
      >
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {['All', ...COMPLAINT_STATUSES].map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === status
                    ? 'bg-brand-600 text-white'
                    : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {status}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    statusFilter === status ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {counts[status] ?? 0}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={routeFilter}
              onChange={(event) => setRouteFilter(event.target.value)}
              className="input-field sm:w-40"
              aria-label="Filter by route"
            >
              <option value="All">All routes</option>
              {(routes.length ? routes : []).map((route) => (
                <option key={route.routeId || route.id} value={route.routeId || route.id}>
                  {route.routeId || route.id}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
              className="input-field sm:w-48"
              aria-label="Filter by category"
            >
              <option value="All">All categories</option>
              {COMPLAINT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>

            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search complaints"
                aria-label="Search complaints"
                className="input-field pl-9"
              />
            </div>
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={filtered}
          keyField="id"
          maxHeightClass="max-h-[600px]"
          emptyText={
            loading ? 'Loading complaints…' : 'No complaints match these filters.'
          }
        />
      </Card>
    </div>
  );
}
