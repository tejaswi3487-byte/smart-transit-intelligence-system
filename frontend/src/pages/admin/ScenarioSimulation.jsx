// Dynamic disruption and what-if simulation.
// Runs real backend calculations through POST /api/simulations and stores
// scenario inputs and results separately in SQLite.

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CloudLightning,
  FlaskConical,
  MapPin,
  RotateCcw,
} from 'lucide-react';
import Badge from '../../components/Badge';
import Card from '../../components/Card';
import DataTable from '../../components/DataTable';
import Notice from '../../components/Notice';
import PageHeader from '../../components/PageHeader';
import StatCard from '../../components/StatCard';
import { apiRequest } from '../../lib/api';
import { formatNumber } from '../../lib/format';

const DISRUPTION_TYPES = [
  'Road closure',
  'Heavy rain / waterlogging',
  'Bus breakdown',
  'Traffic jam',
  'Festival / event',
  'Accident',
];
const SEVERITIES = ['Low', 'Medium', 'High'];
const ROUTE_AVAILABILITY = ['Open', 'Partially blocked', 'Closed'];
const WINDOWS = ['all', 'morning', 'midday', 'evening', 'night'];
const WINDOW_LABEL = {
  all: 'All windows',
  morning: 'Morning peak',
  midday: 'Afternoon (midday)',
  evening: 'Evening peak',
  night: 'Night',
};

const DEFAULT_FORM = {
  scenarioType: 'disruption',
  type: DISRUPTION_TYPES[0],
  routeCode: 'R-101',
  severity: 'Medium',
  durationMin: 60,
  routeAvailability: 'Open',
  timeWindow: 'all',
  demandChangePct: 0,
  peakDemandChangePct: 0,
  availableFleet: '',
  unavailableBuses: 0,
  extraBuses: 0,
  specialEvent: false,
  busCapacity: '',
  connectionId: '',
  location: '',
};

function MetricComparison({ label, original, scenario, suffix = '', digits = 1 }) {
  const originalValue = original ?? 0;
  const scenarioValue = scenario ?? 0;
  const change = Number((scenarioValue - originalValue).toFixed(digits));
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-1 text-base font-bold text-slate-900">
        {formatNumber(scenarioValue)}
        {suffix}
      </p>
      <p className="mt-0.5 text-xs text-slate-500">
        Original: {formatNumber(originalValue)}
        {suffix} · Change: {change > 0 ? '+' : ''}
        {formatNumber(change)}
        {suffix}
      </p>
    </div>
  );
}

export default function ScenarioSimulation({ defaultScenarioType = 'disruption', title }) {
  const [routes, setRoutes] = useState([]);
  const [connections, setConnections] = useState([]);
  const [form, setForm] = useState({
    ...DEFAULT_FORM,
    scenarioType: defaultScenarioType,
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadReference() {
      try {
        const routeData = await apiRequest('/routes');
        if (active) setRoutes(routeData.routes || []);
      } catch {
        // Keep the page usable even if route loading fails.
      }
      try {
        const mapData = await apiRequest('/network/map');
        if (active) setConnections(mapData.connections || []);
      } catch {
        // Connection selection is optional.
      }
    }
    loadReference();
    return () => {
      active = false;
    };
  }, []);

  function updateField(field) {
    return (event) => {
      const value =
        event.target.type === 'checkbox'
          ? event.target.checked
          : event.target.value;
      setForm((previous) => ({ ...previous, [field]: value }));
    };
  }

  async function handleRun(event) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);

    const payload = {
      scenarioType: form.scenarioType,
      type: form.type,
      routeCode: form.routeCode,
      severity: form.severity,
      durationMin: Number(form.durationMin),
      routeAvailability: form.routeAvailability,
      timeWindow: form.timeWindow,
      demandChangePct: Number(form.demandChangePct),
      peakDemandChangePct: Number(form.peakDemandChangePct),
      availableFleet:
        form.availableFleet === '' ? undefined : Number(form.availableFleet),
      unavailableBuses: Number(form.unavailableBuses),
      extraBuses: Number(form.extraBuses),
      specialEvent: form.specialEvent,
      busCapacity: form.busCapacity === '' ? undefined : Number(form.busCapacity),
      connectionId: form.connectionId || undefined,
      location: form.location.trim(),
    };

    try {
      const data = await apiRequest('/simulations', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setResult(data);
    } catch (requestError) {
      setError(requestError.message || 'Scenario calculation failed.');
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setForm({ ...DEFAULT_FORM, scenarioType: defaultScenarioType });
    setResult(null);
    setError(null);
  }

  const original = result?.original?.summary || {};
  const scenario = result?.scenario?.summary || {};
  const affectedRoutes = result?.affected?.routeIds || [];
  const affectedStops = result?.affected?.stopIds || [];
  const affectedConnections = result?.affected?.connectionIds || [];
  const changedRows = (result?.scenario?.rows || []).filter(
    (row) => row.difference?.buses !== 0,
  );

  const allocationColumns = [
    {
      key: 'route',
      header: 'Route',
      render: (row) => (
        <span className="font-semibold text-slate-800">{row.route}</span>
      ),
    },
    {
      key: 'window',
      header: 'Window',
      render: (row) => row.timeWindowLabel || row.timeWindow,
    },
    {
      key: 'original',
      header: 'Original buses',
      align: 'right',
      render: (row) => formatNumber(row.originalBuses),
    },
    {
      key: 'scenario',
      header: 'Scenario buses',
      align: 'right',
      render: (row) => formatNumber(row.scenarioBuses),
    },
    {
      key: 'difference',
      header: 'Difference',
      align: 'right',
      render: (row) => {
        const value = row.difference || 0;
        return (
          <Badge tone={value > 0 ? 'success' : value < 0 ? 'warning' : 'neutral'}>
            {value > 0 ? '+' : ''}
            {formatNumber(value)}
          </Badge>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={title || 'Scenario simulation'}
        description="Change transport conditions and recalculate demand, allocation, utilization and waiting time. Original SQLite data and fixed baseline allocations are not changed."
        badge={
          <Badge tone="warning">
            Simulated scenario · not live traffic or real dispatch
          </Badge>
        }
        actions={
          <button
            type="button"
            onClick={handleReset}
            className="btn-secondary"
            disabled={loading}
          >
            <RotateCcw className="h-4 w-4" />
            Reset
          </button>
        }
      />

      <Notice tone="info" icon={CloudLightning}>
        Every scenario runs the saved demand forecast and the PuLP optimizer on
        the backend. Scenario inputs and results are stored separately in
        SQLite. Original historical data is not changed.
      </Notice>

      <Card title="Scenario inputs" subtitle="Transport conditions to simulate">
        <form onSubmit={handleRun} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Scenario type
            </span>
            <select
              className="input-field"
              value={form.scenarioType}
              onChange={updateField('scenarioType')}
            >
              <option value="disruption">Disruption</option>
              <option value="what-if">What-if</option>
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Disruption type
            </span>
            <select
              className="input-field"
              value={form.type}
              onChange={updateField('type')}
            >
              {DISRUPTION_TYPES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Route
            </span>
            <select
              className="input-field"
              value={form.routeCode}
              onChange={updateField('routeCode')}
            >
              {routes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.id} · {route.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Severity
            </span>
            <select
              className="input-field"
              value={form.severity}
              onChange={updateField('severity')}
            >
              {SEVERITIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Duration (minutes)
            </span>
            <input
              className="input-field"
              type="number"
              min="1"
              max="480"
              value={form.durationMin}
              onChange={updateField('durationMin')}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Route availability
            </span>
            <select
              className="input-field"
              value={form.routeAvailability}
              onChange={updateField('routeAvailability')}
            >
              {ROUTE_AVAILABILITY.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Time window
            </span>
            <select
              className="input-field"
              value={form.timeWindow}
              onChange={updateField('timeWindow')}
            >
              {WINDOWS.map((item) => (
                <option key={item} value={item}>
                  {WINDOW_LABEL[item]}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Demand change (%)
            </span>
            <input
              className="input-field"
              type="number"
              min="-100"
              max="500"
              value={form.demandChangePct}
              onChange={updateField('demandChangePct')}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Peak demand change (%)
            </span>
            <input
              className="input-field"
              type="number"
              min="-100"
              max="500"
              value={form.peakDemandChangePct}
              onChange={updateField('peakDemandChangePct')}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Available fleet
            </span>
            <input
              className="input-field"
              type="number"
              min="0"
              max="200"
              placeholder="42"
              value={form.availableFleet}
              onChange={updateField('availableFleet')}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Unavailable buses
            </span>
            <input
              className="input-field"
              type="number"
              min="0"
              max="200"
              value={form.unavailableBuses}
              onChange={updateField('unavailableBuses')}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Extra buses (what-if)
            </span>
            <input
              className="input-field"
              type="number"
              min="0"
              max="50"
              value={form.extraBuses}
              onChange={updateField('extraBuses')}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Bus capacity override
            </span>
            <input
              className="input-field"
              type="number"
              min="1"
              max="500"
              placeholder="Average"
              value={form.busCapacity}
              onChange={updateField('busCapacity')}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Connection closure (optional)
            </span>
            <select
              className="input-field"
              value={form.connectionId}
              onChange={updateField('connectionId')}
            >
              <option value="">None</option>
              {connections.map((connection) => (
                <option key={connection.id} value={connection.id}>
                  {connection.id} · {connection.fromName} → {connection.toName}
                </option>
              ))}
            </select>
          </label>

          <label className="block md:col-span-2 xl:col-span-3">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              Location / note
            </span>
            <input
              className="input-field"
              value={form.location}
              onChange={updateField('location')}
              placeholder="Optional location or scenario note"
            />
          </label>

          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 md:col-span-2 xl:col-span-3">
            <input
              type="checkbox"
              checked={form.specialEvent}
              onChange={updateField('specialEvent')}
            />
            Special event increases demand
          </label>

          <div className="md:col-span-2 xl:col-span-3">
            <button
              type="submit"
              className="btn-primary disabled:cursor-not-allowed disabled:opacity-60"
              disabled={loading}
            >
              {loading ? 'Running scenario…' : 'Run scenario'}
            </button>
          </div>
        </form>
      </Card>

      {error && (
        <Notice tone="danger" icon={CloudLightning}>
          {error}
        </Notice>
      )}

      {result && (
        <>
          <Card
            title={result.scenarioName || 'Scenario result'}
            subtitle={`Scenario #${result.scenarioId} · ${result.scenarioType} · ${result.generatedAt}`}
          >
            <div className="mb-4 flex flex-wrap gap-2">
              <Badge tone="warning">Simulated scenario</Badge>
              <Badge tone="info">
                Affected routes: {affectedRoutes.length}
              </Badge>
              <Badge tone="neutral">
                Affected stops: {affectedStops.length}
              </Badge>
              <Badge tone="neutral">
                Affected connections: {affectedConnections.length}
              </Badge>
              {result.scenarioId && (
                <Link
                  to={`/admin/network-map?scenarioId=${result.scenarioId}`}
                  className="btn-secondary"
                >
                  <MapPin className="h-4 w-4" />
                  Show on map
                </Link>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricComparison
                label="Fleet availability"
                original={original.availableFleet}
                scenario={scenario.availableFleet}
                suffix=" buses"
                digits={0}
              />
              <MetricComparison
                label="Passenger demand"
                original={original.passengerDemand}
                scenario={scenario.passengerDemand}
                digits={0}
              />
              <MetricComparison
                label="Buses assigned"
                original={original.busesAssignedTotal}
                scenario={scenario.busesAssignedTotal}
                suffix=" bus-windows"
                digits={0}
              />
              <MetricComparison
                label="Average wait"
                original={original.averageWaitMinutes}
                scenario={scenario.averageWaitMinutes}
                suffix=" min"
                digits={1}
              />
              <MetricComparison
                label="Capacity utilization"
                original={original.capacityUtilizationPct}
                scenario={scenario.capacityUtilizationPct}
                suffix="%"
                digits={1}
              />
              <MetricComparison
                label="Unserved passengers"
                original={original.unservedPassengers}
                scenario={scenario.unservedPassengers}
                digits={0}
              />
              <MetricComparison
                label="Passengers served"
                original={original.passengersServed}
                scenario={scenario.passengersServed}
                digits={0}
              />
              <MetricComparison
                label="Peak buses used"
                original={original.peakBusesUsed}
                scenario={scenario.peakBusesUsed}
                suffix=" buses"
                digits={0}
              />
            </div>

            <div className="mt-4">
              <p className="text-sm font-semibold text-slate-800">
                Affected routes
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {affectedRoutes.map((routeId) => (
                  <Badge key={routeId} tone="danger">
                    {routeId}
                  </Badge>
                ))}
              </div>
            </div>
          </Card>

          <Card
            title="Allocation comparison"
            subtitle="Original vs simulated scenario by route and time window"
          >
            <DataTable
              columns={allocationColumns}
              rows={result.allocationComparison || []}
              keyField={(row) => `${row.route}-${row.timeWindow}`}
              emptyText="No allocation changes."
              maxHeightClass="max-h-96"
            />
          </Card>

          <Card title="Calculation explanations" subtitle="How the scenario changed the plan">
            <ul className="space-y-2 text-sm text-slate-700">
              {(result.scenario?.explanations || []).map((item) => (
                <li key={item.route} className="rounded-lg bg-slate-50 p-3">
                  <span className="font-semibold text-slate-900">
                    {item.route} · {item.routeName}:
                  </span>{' '}
                  {item.text}
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Assumptions and constraints" subtitle="Scenario model notes">
            <details className="text-sm text-slate-700">
              <summary className="cursor-pointer font-semibold text-slate-900">
                Show assumptions
              </summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {(result.scenario?.assumptions || []).map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </details>
            <details className="mt-2 text-sm text-slate-700">
              <summary className="cursor-pointer font-semibold text-slate-900">
                Show constraints
              </summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {(result.scenario?.constraints || []).map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </details>
          </Card>
        </>
      )}
    </div>
  );
}
