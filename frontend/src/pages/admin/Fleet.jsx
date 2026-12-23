// Bus fleet management: searchable, filterable list of all buses.

import { useEffect, useMemo, useState } from 'react';
import { Bus, CheckCircle2, Search, Wrench } from 'lucide-react';
import Badge, { BUS_STATUS_TONE } from '../../components/Badge';
import Card from '../../components/Card';
import DataTable from '../../components/DataTable';
import PageHeader from '../../components/PageHeader';
import StatCard from '../../components/StatCard';
import { apiRequest } from '../../lib/api';

const STATUS_FILTERS = ['All', 'On Route', 'Available', 'Maintenance'];

export default function Fleet() {
  const [buses, setBuses] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusFilter, setStatusFilter] = useState('All');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest('/buses')
      .then((data) => {
        if (active) {
          setBuses(data.buses || []);
          setSummary(data.summary || null);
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

  const counts = useMemo(
    () => ({
      All: buses.length,
      'On Route': buses.filter((bus) => bus.status === 'On Route').length,
      Available: buses.filter((bus) => bus.status === 'Available').length,
      Maintenance: buses.filter((bus) => bus.status === 'Maintenance').length,
    }),
    [buses],
  );

  const filteredBuses = useMemo(() => {
    const search = query.trim().toLowerCase();
    return buses.filter((bus) => {
      const matchesStatus = statusFilter === 'All' || bus.status === statusFilter;
      if (!matchesStatus) return false;
      if (!search) return true;
      return [bus.regNo, bus.routeCode || '', bus.status, bus.availabilityStatus || '']
        .join(' ')
        .toLowerCase()
        .includes(search);
    });
  }, [buses, statusFilter, query]);

  const columns = [
    {
      key: 'regNo',
      header: 'Bus',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-semibold text-slate-900">{row.regNo}</p>
          <p className="text-xs text-slate-400">{row.id}</p>
        </div>
      ),
    },
    {
      key: 'capacity',
      header: 'Seats',
      align: 'right',
      render: (row) => row.capacity,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge tone={BUS_STATUS_TONE[row.status] || 'neutral'} dot>
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'routeCode',
      header: 'Assigned route',
      render: (row) =>
        row.routeCode ? <Badge tone="info">{row.routeCode}</Badge> : <span className="text-slate-400">—</span>,
    },
    {
      key: 'availabilityStatus',
      header: 'Availability',
      render: (row) => <span className="whitespace-nowrap text-slate-500">{row.availabilityStatus}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bus Fleet Management"
        description="Browse the fleet, check which buses are on the road, and see which buses are free or in maintenance."
        badge={<Badge tone="info">Live backend data</Badge>}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Bus} label="Total buses" value={summary?.totalBuses ?? buses.length} hint="From SQLite" tone="blue" />
        <StatCard icon={Bus} label="On route" value={summary?.onRoute ?? 0} hint="Serving passengers now" tone="indigo" />
        <StatCard icon={CheckCircle2} label="Available" value={summary?.available ?? 0} hint="Spare buses at the depot" tone="teal" />
        <StatCard icon={Wrench} label="In maintenance" value={summary?.maintenance ?? 0} hint="Not in service" tone="amber" />
      </div>

      <Card
        title="Fleet list"
        subtitle={loading ? 'Loading fleet…' : `Showing ${filteredBuses.length} of ${buses.length} buses`}
        padded={false}
      >
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((status) => (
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
                  {counts[status]}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search bus, route or driver"
              aria-label="Search buses"
              className="input-field pl-9"
            />
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={filteredBuses}
          keyField="id"
          maxHeightClass="max-h-[560px]"
          emptyText="No buses match this filter."
        />
      </Card>
    </div>
  );
}
