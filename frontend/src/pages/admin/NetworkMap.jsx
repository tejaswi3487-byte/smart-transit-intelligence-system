// Interactive simulated transport network map.
// Data comes from GET /api/network/map (SQLite routes, stops, connections,
// demand_history, allocations, disruptions and buses). The "Run optimizer &
// refresh map" button calls GET /api/allocation first, then reloads the map.
// All bus positions are simulated along assigned route paths. This is not GPS
// tracking and not live traffic information.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bus,
  Map as MapIcon,
  MapPin,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Shuffle,
} from 'lucide-react';
import Badge from '../../components/Badge';
import Card from '../../components/Card';
import DataTable from '../../components/DataTable';
import NetworkMapView from '../../components/NetworkMapView';
import Notice from '../../components/Notice';
import PageHeader from '../../components/PageHeader';
import StatCard from '../../components/StatCard';
import { apiRequest } from '../../lib/api';
import { formatDateTime, formatNumber } from '../../lib/format';

const WINDOW_SHORT = {
  morning: 'Morning',
  midday: 'Afternoon',
  evening: 'Evening',
  night: 'Night',
};

const SEVERITIES = ['High', 'Medium', 'Low'];

function signed(value, suffix = '') {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const number = Number(value);
  const sign = number > 0 ? '+' : number < 0 ? '−' : '';
  return `${sign}${Math.abs(number)}${suffix}`;
}

function DiffBadge({ value }) {
  if (!value) return <span className="text-xs text-slate-400">0</span>;
  return <Badge tone={value > 0 ? 'success' : 'warning'}>{signed(value)}</Badge>;
}

function Metric({ label, value, hint }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-base font-bold text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{hint}</p>}
    </div>
  );
}

function zeroAllocation() {
  return {
    baselineBuses: 0,
    optimizedBuses: 0,
    difference: 0,
    minRequiredBuses: 0,
    meetsMinimumService: true,
    predictedDemand: 0,
    capacity: 0,
    servedPassengers: 0,
    unservedPassengers: 0,
    waitMinutes: null,
    utilizationPct: 0,
  };
}

export default function NetworkMap() {
  const [searchParams] = useSearchParams();
  const scenarioId = searchParams.get('scenarioId');
  const [scenario, setScenario] = useState(null);
  const [mapData, setMapData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [windowId, setWindowId] = useState('morning');
  const [plan, setPlan] = useState('optimized');
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [selectedStopId, setSelectedStopId] = useState(null);
  const [showConnections, setShowConnections] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [simTime, setSimTime] = useState(0);
  const [focusRequest, setFocusRequest] = useState({ mode: 'all', token: 0 });
  const [busRouteFilter, setBusRouteFilter] = useState('all');

  // Disruption activation is a local demonstration only (not saved).
  const [disruption, setDisruption] = useState(null);
  const [disruptionForm, setDisruptionForm] = useState({
    routeId: 'R-103',
    type: 'Road closure',
    severity: 'High',
  });

  const didInitRef = useRef(false);

  useEffect(() => {
    if (!scenarioId) {
      setScenario(null);
      return;
    }
    let active = true;
    apiRequest(`/scenarios/${scenarioId}`)
      .then((data) => {
        if (active) setScenario(data);
      })
      .catch(() => {
        if (active) setScenario(null);
      });
    return () => {
      active = false;
    };
  }, [scenarioId]);

  const loadMap = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await apiRequest('/network/map');
      setMapData(data);
      setError(null);
      if (!didInitRef.current) {
        didInitRef.current = true;
        const active = (data.disruptions || []).find((item) => item.active);
        if (active) {
          setDisruption({ ...active, source: 'database', active: true });
        }
        const defaultRoute = active?.routeId || data.routes?.[0]?.id || 'R-101';
        setDisruptionForm((previous) => ({
          ...previous,
          routeId: defaultRoute,
          type: data.disruptionTypes?.[0] || previous.type,
        }));
        if (data.windows?.some((item) => item.id === 'morning')) {
          setWindowId('morning');
        }
      }
    } catch (requestError) {
      setError(requestError.message || 'Cannot reach the backend.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadMap();
  }, [loadMap]);

  useEffect(() => {
    if (!playing || !mapData) return undefined;
    const timer = setInterval(() => setSimTime((value) => value + 0.8), 800);
    return () => clearInterval(timer);
  }, [playing, mapData]);

  async function runOptimizerAndRefresh() {
    setRefreshing(true);
    setError(null);
    try {
      // Recalculate the PuLP allocation and save recommended values first.
      await apiRequest('/allocation');
      const data = await apiRequest('/network/map');
      setMapData(data);
    } catch (requestError) {
      setError(requestError.message || 'Could not refresh the allocation.');
    } finally {
      setRefreshing(false);
    }
  }

  const header = (
    <PageHeader
      title="Simulated Transport Network Map"
      description="Explore routes, bus stops, stop connections, demand and simulated buses on OpenStreetMap. Adjust the time window or select a route and stop."
      badge={<Badge tone="warning">Simulated demonstration · not GPS or live traffic</Badge>}
      actions={
        <button
          type="button"
          onClick={runOptimizerAndRefresh}
          disabled={refreshing || loading}
          className="btn-primary disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Running optimizer…' : 'Run optimizer & refresh map'}
        </button>
      }
    />
  );

  const scenarioNotice = scenario ? (
    <Notice tone="info" icon={AlertTriangle}>
      Scenario #{scenario.id} ({scenario.results?.scenarioName || 'simulated'}): highlighting{' '}
      {(scenario.results?.affected?.routeIds || []).length} affected routes, {scenario.results?.affected?.stopIds?.length || 0}{' '}
      stops and {scenario.results?.affected?.connectionIds?.length || 0} connections. Bus
      positions remain simulated.
    </Notice>
  ) : null;

  if (error && !mapData) {
    return (
      <div className="space-y-6">
        {header}
        <Notice tone="danger" icon={AlertTriangle}>
          {error} Start the Flask backend to load network map data from SQLite.
        </Notice>
      </div>
    );
  }

  if (!mapData) {
    return (
      <div className="space-y-6">
        {header}
        {scenarioNotice}
        <Card title="Loading simulated network map">
          <p className="text-sm text-slate-500">
            Loading routes, stops, connections, allocations and simulated buses from the
            Flask backend…
          </p>
        </Card>
      </div>
    );
  }

  const windows = mapData.windows || [];
  const currentWindow = windows.find((item) => item.id === windowId) || windows[0];
  const routeById = Object.fromEntries(mapData.routes.map((route) => [route.id, route]));
  const stopById = Object.fromEntries(mapData.stops.map((stop) => [stop.id, stop]));

  const routeStats = mapData.routes.map((route) => {
    const alloc = route.windows?.[windowId] || zeroAllocation();
    return { ...route, alloc };
  });
  const updatedRouteIds = routeStats
    .filter((route) => route.alloc.difference !== 0)
    .map((route) => route.id);

  const simulatedForWindow = mapData.simulatedBuses?.[windowId] || {};
  const planBuses = simulatedForWindow[plan] || [];
  const unassignedBuses = simulatedForWindow[`${plan}Unassigned`] || [];
  const simulatedCounts = mapData.simulatedBusCounts?.[windowId]?.[plan] || {};

  const selectedRoute = selectedRouteId ? routeById[selectedRouteId] || null : null;
  const selectedRouteStats = selectedRoute
    ? routeStats.find((route) => route.id === selectedRoute.id) || null
    : null;
  const selectedRouteAlloc = selectedRouteStats?.alloc || zeroAllocation();
  const selectedRouteStops = selectedRoute
    ? selectedRoute.stopIds.map((id) => stopById[id]).filter(Boolean)
    : [];
  const selectedStop = selectedStopId ? stopById[selectedStopId] || null : null;

  const scenarioRouteIds =
    scenario?.results?.affected?.routeIds ||
    scenario?.results?.mapImpact?.highlightedRouteIds ||
    [];
  const activeDisruption = disruption;
  const disruptedRouteIds = activeDisruption
    ? [activeDisruption.routeId]
    : scenarioRouteIds;
  const disruptedStopIds = new Set();
  disruptedRouteIds.forEach((routeId) => {
    (routeById[routeId]?.stopIds || []).forEach((stopId) => disruptedStopIds.add(stopId));
  });
  const affectedRouteIds = activeDisruption
    ? mapData.disruptionImpact?.[activeDisruption.routeId] || [activeDisruption.routeId]
    : [];
  const affectedRoutes = affectedRouteIds
    .map((routeId) => routeById[routeId])
    .filter(Boolean);
  const affectedSimulatedBuses = planBuses.filter((bus) =>
    affectedRouteIds.includes(bus.assignedRouteId),
  ).length;

  const windowTotals = windows.map((window) => {
    const rows = mapData.routes.map((route) => route.windows?.[window.id] || zeroAllocation());
    return {
      ...window,
      baseline: rows.reduce((sum, item) => sum + item.baselineBuses, 0),
      optimized: rows.reduce((sum, item) => sum + item.optimizedBuses, 0),
    };
  });

  const matrixColumns = [
    {
      key: 'route',
      header: 'Route',
      render: (row) => (
        <div className="flex items-start gap-2.5">
          <span
            className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: row.color }}
          />
          <div>
            <Badge tone="info">{row.code}</Badge>
            <p className="mt-1 whitespace-nowrap text-xs text-slate-500">{row.name}</p>
          </div>
        </div>
      ),
    },
    ...windows.map((window) => ({
      key: window.id,
      header: `${window.label} · ${window.start}–${window.end}`,
      align: 'right',
      render: (row) => {
        const alloc = row.windows?.[window.id];
        if (!alloc) return '—';
        const tone =
          alloc.difference > 0
            ? 'bg-emerald-50 ring-1 ring-emerald-200'
            : alloc.difference < 0
              ? 'bg-amber-50 ring-1 ring-amber-200'
              : '';
        return (
          <div
            className={`inline-flex flex-col items-end gap-0.5 rounded-lg px-2 py-1 ${
              window.id === windowId ? tone || 'bg-slate-50' : tone
            }`}
          >
            <span className="whitespace-nowrap text-xs">
              <span className="text-slate-500">{alloc.baselineBuses}</span>
              <span className="mx-1 text-slate-400">→</span>
              <span className="font-semibold text-slate-900">{alloc.optimizedBuses}</span>
            </span>
            <DiffBadge value={alloc.difference} />
          </div>
        );
      },
    })),
  ];

  const busRows = planBuses
    .filter((bus) => busRouteFilter === 'all' || bus.assignedRouteId === busRouteFilter)
    .map((bus) => ({ ...bus, key: `${bus.plan}-${bus.window}-${bus.busId}` }));

  const busColumns = [
    {
      key: 'busNumber',
      header: 'Simulated bus',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-semibold text-slate-900">{row.busNumber}</p>
          <p className="text-xs text-slate-400">{row.busId}</p>
        </div>
      ),
    },
    {
      key: 'capacity',
      header: 'Capacity',
      align: 'right',
      render: (row) => `${row.capacity} seats`,
    },
    {
      key: 'assignedRouteId',
      header: 'Assigned route',
      render: (row) => (
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: row.routeColor }}
          />
          <Badge tone="info">{row.assignedRouteCode}</Badge>
          <span className="max-w-[170px] truncate text-xs text-slate-500">
            {row.assignedRouteName}
          </span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Bus status',
      render: (row) => (
        <Badge tone={row.status === 'On Route' ? 'info' : 'success'} dot>
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'allocationStatus',
      header: 'Allocation status',
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <span
            className={
              row.isChangedAllocation
                ? 'font-semibold text-amber-700'
                : 'text-slate-600'
            }
          >
            {row.allocationStatus}
          </span>
          <Badge tone={row.isChangedAllocation ? 'warning' : row.plan === 'baseline' ? 'neutral' : 'teal'}>
            {row.plan === 'baseline'
              ? 'Baseline plan'
              : row.isChangedAllocation
                ? 'Updated allocation'
                : 'Same as baseline route'}
          </Badge>
        </div>
      ),
    },
    {
      key: 'baselineRouteId',
      header: 'Database route (baseline)',
      render: (row) =>
        row.baselineRouteId ? (
          <span className="whitespace-nowrap text-xs text-slate-500">{row.baselineRouteId}</span>
        ) : (
          <span className="text-xs text-slate-400">Spare pool</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      {header}
      {scenarioNotice}

      {error && (
        <Notice tone="warning" icon={AlertTriangle}>
          Refresh failed: {error}. Showing the last loaded map data.
        </Notice>
      )}

      <Notice tone="warning" icon={AlertTriangle}>
        <strong>Simulated demonstration.</strong> All data is simulated. Route lines follow
        ordered stop coordinates from SQLite. Bus positions are calculated along each bus&apos;s
        assigned route stop path for this demonstration. This is <strong>not GPS tracking</strong>{' '}
        and there is <strong>no live traffic information</strong>. No real bus locations are used.
      </Notice>

      <Notice tone="info">
        <strong>Optimizer link:</strong> press <strong>Run optimizer &amp; refresh map</strong> to
        run the PuLP allocation again, refresh the route-by-time allocation display and update
        the simulated buses on each route. Baseline buses come from
        allocations.current_buses. Recommended buses come from
        allocations.recommended_buses. These are planning values, not real dispatch orders.
      </Notice>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={MapIcon}
          label="Routes on map"
          value={mapData.routes.length}
          hint={`${mapData.routes.filter((route) => route.routeCategory === 'Trunk').length} Trunk · ${
            mapData.routes.filter((route) => route.routeCategory === 'Feeder').length
          } Feeder · all shown`}
          tone="blue"
        />
        <StatCard
          icon={MapPin}
          label="Bus stops"
          value={mapData.stops.length}
          hint={`${mapData.highDemandStops} high demand (≥ ${formatNumber(
            mapData.highDemandThreshold,
          )}/day) · ${mapData.normalDemandStops} normal · ${mapData.connections.length} connections`}
          tone="teal"
        />
        <StatCard
          icon={Bus}
          label={`Simulated buses · ${currentWindow?.label || windowId}`}
          value={planBuses.length}
          hint={`${plan === 'optimized' ? 'Recommended' : 'Baseline'} plan · ${
            mapData.fleet.available
          } available · ${unassignedBuses.length} spare not shown · ${mapData.fleet.maintenance} in maintenance`}
          tone="indigo"
        />
        <StatCard
          icon={Shuffle}
          label="Routes with changed allocation"
          value={`${updatedRouteIds.length} / ${mapData.routes.length}`}
          hint={`Recommended vs baseline in ${currentWindow?.label || windowId} · ${
            mapData.fleet.onRouteCurrent
          } buses on route in fleet data`}
          tone="amber"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card
            title="Interactive transport network map"
            subtitle="OpenStreetMap tiles · route paths follow ordered stops · click a route, stop or bus"
            badge={
              <Badge tone={playing ? 'success' : 'neutral'} dot>
                {playing ? 'Simulated bus movement running' : 'Simulated bus movement paused'}
              </Badge>
            }
            padded={false}
            bodyClassName="p-3"
          >
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div>
                <label htmlFor="map-window" className="sr-only">
                  Time window
                </label>
                <select
                  id="map-window"
                  value={windowId}
                  onChange={(event) => setWindowId(event.target.value)}
                  className="input-field w-auto min-w-[190px] py-1.5 text-xs"
                >
                  {windows.map((window) => (
                    <option key={window.id} value={window.id}>
                      {window.label} ({window.start}–{window.end})
                    </option>
                  ))}
                </select>
              </div>

              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setPlan('optimized')}
                  className={`rounded-md px-3 py-1.5 transition ${
                    plan === 'optimized'
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  Recommended allocation
                </button>
                <button
                  type="button"
                  onClick={() => setPlan('baseline')}
                  className={`rounded-md px-3 py-1.5 transition ${
                    plan === 'baseline'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  Baseline allocation
                </button>
              </div>

              <button
                type="button"
                onClick={() => setPlaying((value) => !value)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {playing ? 'Pause buses' : 'Play buses'}
              </button>

              <button
                type="button"
                onClick={() => setSimTime(0)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset positions
              </button>

              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={showConnections}
                  onChange={(event) => setShowConnections(event.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                Stop connections
              </label>

              {selectedRouteId && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRouteId(null);
                    setFocusRequest({ mode: 'all', token: Date.now() });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 transition hover:bg-brand-50"
                >
                  Show all routes
                </button>
              )}
            </div>

            <NetworkMapView
              routes={mapData.routes}
              stops={mapData.stops}
              connections={mapData.connections}
              buses={planBuses}
              selectedRouteId={selectedRouteId}
              selectedStopId={selectedStopId}
              disruptedRouteIds={disruptedRouteIds}
              disruptedStopIds={disruptedStopIds}
              updatedRouteIds={updatedRouteIds}
              showConnections={showConnections}
              simTime={simTime}
              center={mapData.center}
              bounds={mapData.bounds}
              focusRequest={focusRequest}
              onSelectRoute={(routeId) => {
                setSelectedRouteId(routeId);
                setFocusRequest({ mode: 'selected', token: Date.now() });
              }}
              onSelectStop={(stopId) => setSelectedStopId(stopId)}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-3 text-xs text-slate-400">
              <span>
                Showing {planBuses.length} simulated buses for the{' '}
                <strong className="font-semibold text-slate-600">
                  {currentWindow?.label || windowId}
                </strong>{' '}
                window ({plan === 'optimized' ? 'recommended' : 'baseline'} allocation).{' '}
                {unassignedBuses.length} available spare buses are not shown on routes.
              </span>
              <span>
                Map data generated: {formatDateTime(mapData.generatedAt)} · OpenStreetMap
              </span>
            </div>
          </Card>

          <Card
            title="Map legend"
            subtitle="Simulated demonstration symbols and route colours"
            badge={<Badge tone="warning">Simulated</Badge>}
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <LegendItem
                symbol={
                  <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-slate-500 shadow" />
                }
                label="Bus stop"
                hint="Circle marker. Click it to see stop name, connections and demand."
              />
              <LegendItem
                symbol={
                  <span className="h-4 w-4 rounded-full border-2 border-white bg-green-600 shadow" />
                }
                label="Normal-demand stop"
                hint="Green marker: below 1,200 average daily boardings."
              />
              <LegendItem
                symbol={
                  <span className="h-5 w-5 rounded-full border-2 border-white bg-orange-500 shadow" />
                }
                label="High-demand stop"
                hint={`Orange marker: ≥ ${formatNumber(mapData.highDemandThreshold)} average daily boardings.`}
              />
              <LegendItem
                symbol={
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-teal-600 text-white shadow"
                    aria-hidden="true"
                  >
                    <Bus className="h-3.5 w-3.5" />
                  </span>
                }
                label="Simulated bus"
                hint="Bus icon in route colour. Amber ring = new or reassigned in the recommended plan."
              />
              <LegendItem
                symbol={
                  <span className="flex flex-col items-center gap-0.5">
                    <span className="h-0.5 w-8 border-t-2 border-dashed border-red-600" />
                    <span className="h-3 w-3 rounded-full bg-red-600" />
                  </span>
                }
                label="Disrupted route / area"
                hint="Red dashed route line and red stop markers for the active simulated disruption."
              />
              <LegendItem
                symbol={
                  <span className="h-0.5 w-8 border-t-2 border-dashed border-slate-500" />
                }
                label="Route connection"
                hint="Grey dashed line from route_connections: direct stop-to-stop link."
              />
              <LegendItem
                symbol={<span className="h-1 w-8 rounded-full bg-blue-600" />}
                label="Bus route path"
                hint="Solid coloured line following the route's ordered stops."
              />
            </div>

            <div className="mt-4 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Route colours
              </p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
                {mapData.routes.map((route) => (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => {
                      setSelectedRouteId(route.id);
                      setFocusRequest({ mode: 'selected', token: Date.now() });
                    }}
                    className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900"
                  >
                    <span
                      className="h-1 w-6 rounded-full"
                      style={{ backgroundColor: route.color }}
                    />
                    <span className="font-semibold">{route.code}</span>
                    <span className="text-slate-400">{route.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-slate-400">
              High-demand threshold: {formatNumber(mapData.highDemandThreshold)} average daily
              boardings from simulated demand_history ({mapData.highDemandStops} high-demand,{' '}
              {mapData.normalDemandStops} normal-demand stops). While a disruption is active, red
              markers replace green/orange stop colours on affected stops; open the marker to see
              its demand details. Stop-to-stop connections come from SQLite route_connections with
              stops {mapData.stops.length} and connections {mapData.connections.length}.
            </p>
          </Card>
        </div>

        <div className="space-y-6">
          <Card
            title="Routes"
            subtitle={`${mapData.routes.length} routes from SQLite · click to select`}
            action={
              selectedRouteId ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRouteId(null);
                    setFocusRequest({ mode: 'all', token: Date.now() });
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Show all
                </button>
              ) : null
            }
          >
            <div className="thin-scroll max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
              {routeStats.map((route) => {
                const selected = route.id === selectedRouteId;
                return (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => {
                      setSelectedRouteId(route.id);
                      setFocusRequest({ mode: 'selected', token: Date.now() });
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${
                      selected
                        ? 'border-brand-300 bg-brand-50 text-brand-800'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-3 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: route.color }}
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold uppercase tracking-wide">
                          {route.code} · {route.routeCategory}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          {route.name}
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5 text-xs">
                      <span className="font-semibold text-slate-700">
                        {route.alloc.optimizedBuses} buses
                      </span>
                      <DiffBadge value={route.alloc.difference} />
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Bus counts show the recommended allocation for {currentWindow?.label || windowId}.
              Change badges show the difference from the baseline allocation.
            </p>
          </Card>

          <Card
            title="Selected route"
            subtitle="Stops, predicted demand, allocated buses, travel time, utilization and wait"
            badge={
              selectedRouteStats?.alloc.difference ? (
                <DiffBadge value={selectedRouteStats.alloc.difference} />
              ) : null
            }
          >
            {selectedRouteStats ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2">
                  <span
                    className="mt-1 h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: selectedRouteStats.color }}
                  />
                  <div>
                    <p className="font-semibold text-slate-900">
                      {selectedRouteStats.code} · {selectedRouteStats.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {selectedRouteStats.routeCategory} ·{' '}
                      {selectedRouteStats.stopCount} stops · {selectedRouteStats.distanceKm} km
                      {disruptedRouteIds.includes(selectedRouteStats.id) && (
                        <span className="ml-2 font-semibold text-red-600">
                          Disrupted route (simulated)
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Metric
                    label="Estimated travel time"
                    value={`${selectedRouteStats.tripMinutes} min`}
                    hint={`Round trip ${selectedRouteStats.roundTripMinutes} min (includes 8 min turnaround)`}
                  />
                  <Metric
                    label="Allocated buses"
                    value={`${selectedRouteAlloc.optimizedBuses} recommended`}
                    hint={`Baseline ${selectedRouteAlloc.baselineBuses} · ${signed(
                      selectedRouteAlloc.difference,
                    )} · minimum ${selectedRouteStats.minimumRequiredBuses}`}
                  />
                  <Metric
                    label={`Predicted demand · ${currentWindow?.label || windowId}`}
                    value={formatNumber(selectedRouteAlloc.predictedDemand)}
                    hint={`Route day total ${formatNumber(selectedRouteStats.dailyPredictedDemand)} across 4 windows`}
                  />
                  <Metric
                    label="Capacity utilization"
                    value={`${Number(selectedRouteAlloc.utilizationPct || 0).toFixed(1)}%`}
                    hint={`Capacity ${formatNumber(selectedRouteAlloc.capacity)} · unserved ${formatNumber(
                      selectedRouteAlloc.unservedPassengers,
                    )}`}
                  />
                  <Metric
                    label="Estimated waiting time"
                    value={
                      selectedRouteAlloc.waitMinutes === null ||
                      selectedRouteAlloc.waitMinutes === undefined
                        ? '—'
                        : `${selectedRouteAlloc.waitMinutes} min`
                    }
                    hint="Half-headway estimate (regular service, random arrivals)"
                  />
                  <Metric
                    label="Simulated buses drawn"
                    value={simulatedCounts[selectedRouteStats.id] ?? 0}
                    hint={`${plan === 'optimized' ? 'Recommended' : 'Baseline'} allocation · ${selectedRouteStats.stopIds.length} stops in order`}
                  />
                </div>

                {!selectedRouteAlloc.meetsMinimumService && (
                  <Notice tone="warning" icon={AlertTriangle}>
                    Recommended buses are below the minimum service requirement of{' '}
                    {selectedRouteStats.minimumRequiredBuses} for this window.
                  </Notice>
                )}

                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Stops in travel order ({selectedRouteStops.length})
                  </p>
                  <ol className="thin-scroll max-h-[230px] space-y-1.5 overflow-y-auto pr-1">
                    {selectedRouteStops.map((stop, index) => (
                      <li key={stop.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedStopId(stop.id)}
                          className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                            selectedStopId === stop.id
                              ? 'border-brand-300 bg-brand-50'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-50 text-[10px] font-bold text-teal-700">
                            {index + 1}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-medium text-slate-700">
                            {stop.name}
                          </span>
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              disruptedStopIds.has(stop.id)
                                ? 'bg-red-600'
                                : stop.demandLevel === 'high'
                                  ? 'bg-orange-500'
                                  : 'bg-green-600'
                            }`}
                          />
                          <span className="shrink-0 text-slate-400">
                            {formatNumber(stop.estimatedDailyBoardings)}/day
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-slate-500">
                Select a route from the list, click a coloured route line on the map, or click a
                simulated bus. The selected route shows its stops, predicted demand, allocated
                buses, estimated travel time, utilization and waiting-time estimates.
              </p>
            )}
          </Card>

          <Card
            title="Selected stop"
            subtitle="Route connections and simulated passenger demand"
            badge={
              selectedStop ? (
                <Badge tone={selectedStop.demandLevel === 'high' ? 'warning' : 'success'} dot>
                  {selectedStop.demandLevel === 'high' ? 'High demand' : 'Normal demand'}
                </Badge>
              ) : null
            }
          >
            {selectedStop ? (
              <div className="space-y-4">
                <div>
                  <p className="text-base font-semibold text-slate-900">{selectedStop.name}</p>
                  <p className="text-xs text-slate-500">
                    Stop {selectedStop.id} ·{' '}
                    {selectedStop.isAccessible ? 'accessible' : 'not accessible'}
                    {disruptedStopIds.has(selectedStop.id) && (
                      <span className="ml-2 font-semibold text-red-600">
                        Disrupted area (simulated)
                      </span>
                    )}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Metric
                    label="Estimated demand"
                    value={`${formatNumber(selectedStop.estimatedDailyBoardings)} boardings/day`}
                    hint={`Average over ${selectedStop.sampleDays} simulated days`}
                  />
                  <Metric
                    label="Boarding / alighting"
                    value={`${formatNumber(selectedStop.estimatedDailyBoardings)} / ${formatNumber(
                      selectedStop.estimatedDailyAlightings,
                    )} per day`}
                    hint={`Totals: ${formatNumber(selectedStop.totalBoardings)} boardings · ${formatNumber(
                      selectedStop.totalAlightings,
                    )} alightings`}
                  />
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Routes serving this stop
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedStop.routeIds?.length ? (
                      selectedStop.routeIds.map((routeId) => (
                        <button
                          key={routeId}
                          type="button"
                          onClick={() => {
                            setSelectedRouteId(routeId);
                            setFocusRequest({ mode: 'selected', token: Date.now() });
                          }}
                          className="rounded-full"
                        >
                          <Badge tone="info">{routeId}</Badge>
                        </button>
                      ))
                    ) : (
                      <span className="text-xs text-slate-400">No routes</span>
                    )}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Route connections ({selectedStop.connections?.length || 0})
                  </p>
                  {selectedStop.connections?.length ? (
                    <ul className="thin-scroll max-h-[220px] space-y-1.5 overflow-y-auto pr-1 text-xs">
                      {selectedStop.connections.map((connection) => (
                        <li
                          key={`${connection.stopId}-${connection.travelMinutes}`}
                          className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5"
                        >
                          <div>
                            <p className="font-medium text-slate-700">
                              {connection.stopName}
                            </p>
                            <p className="text-slate-400">
                              {connection.routeIds?.join(' · ') || '—'} ·{' '}
                              {connection.connectionType}
                            </p>
                          </div>
                          <span className="shrink-0 whitespace-nowrap font-semibold text-slate-600">
                            {connection.travelMinutes} min · {connection.distanceKm} km
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-400">No direct stop connections.</p>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-slate-500">
                Select a stop marker on the map or a stop in the selected route list. You will see
                the stop name, route connections, estimated passenger demand and boarding /
                alighting information.
              </p>
            )}
          </Card>

          <Card
            title="Disruptions & affected routes"
            subtitle="Seeded disruption records and simulated activation"
            badge={
              <Badge tone={activeDisruption ? 'danger' : 'success'} dot>
                {activeDisruption ? 'Simulated disruption active' : 'No disruption active'}
              </Badge>
            }
          >
            {activeDisruption ? (
              <div className="rounded-xl border border-red-200 bg-red-50/70 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-red-800">
                      {activeDisruption.routeId} · {activeDisruption.type}
                    </p>
                    <p className="mt-0.5 text-xs text-red-700">
                      Severity {activeDisruption.severity} · {activeDisruption.durationMin} min ·
                      Source: {activeDisruption.source === 'database' ? `database record ${activeDisruption.id} (${activeDisruption.status})` : activeDisruption.source}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDisruption(null)}
                    className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    Clear
                  </button>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-red-800">
                  Red markers show the {routeById[activeDisruption.routeId]?.stopIds.length || 0}{' '}
                  stops on the disrupted route. {affectedRoutes.length} affected routes share stops
                  with it. {affectedSimulatedBuses} simulated buses are currently assigned to
                  affected routes ({currentWindow?.label || windowId} · {plan} plan).
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {affectedRoutes.map((route) => (
                    <button
                      key={route.id}
                      type="button"
                      onClick={() => {
                        setSelectedRouteId(route.id);
                        setFocusRequest({ mode: 'selected', token: Date.now() });
                      }}
                      className="rounded-full"
                    >
                      <Badge tone={route.id === activeDisruption.routeId ? 'danger' : 'warning'}>
                        {route.code}
                      </Badge>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                No simulated disruption is active. All stops use their normal or high-demand
                marker colour.
              </p>
            )}

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Activate simulated disruption (demo only)
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <div>
                  <label htmlFor="disruption-route" className="mb-1 block text-xs font-medium text-slate-600">
                    Route
                  </label>
                  <select
                    id="disruption-route"
                    value={disruptionForm.routeId}
                    onChange={(event) =>
                      setDisruptionForm((previous) => ({
                        ...previous,
                        routeId: event.target.value,
                      }))
                    }
                    className="input-field py-1.5 text-xs"
                  >
                    {mapData.routes.map((route) => (
                      <option key={route.id} value={route.id}>
                        {route.code} · {route.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="disruption-type" className="mb-1 block text-xs font-medium text-slate-600">
                    Type
                  </label>
                  <select
                    id="disruption-type"
                    value={disruptionForm.type}
                    onChange={(event) =>
                      setDisruptionForm((previous) => ({
                        ...previous,
                        type: event.target.value,
                      }))
                    }
                    className="input-field py-1.5 text-xs"
                  >
                    {(mapData.disruptionTypes || []).map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="disruption-severity" className="mb-1 block text-xs font-medium text-slate-600">
                    Severity
                  </label>
                  <select
                    id="disruption-severity"
                    value={disruptionForm.severity}
                    onChange={(event) =>
                      setDisruptionForm((previous) => ({
                        ...previous,
                        severity: event.target.value,
                      }))
                    }
                    className="input-field py-1.5 text-xs"
                  >
                    {SEVERITIES.map((severity) => (
                      <option key={severity} value={severity}>
                        {severity}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDisruption({
                    id: 'SIM',
                    routeId: disruptionForm.routeId,
                    type: disruptionForm.type,
                    severity: disruptionForm.severity,
                    durationMin: 30,
                    status: 'Simulated',
                    source: 'Admin simulated activation (not saved)',
                    active: true,
                  })
                }
                className="btn-primary mt-3 w-full justify-center py-2 text-xs"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Activate simulated disruption
              </button>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                This is a local demonstration. It is not saved to SQLite and does not change real
                services. Affected routes are the disrupted route plus routes that share any stop
                with it.
              </p>
            </div>

            <div className="mt-4">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Disruption records in SQLite ({mapData.disruptions.length})
              </p>
              <ul className="space-y-1.5">
                {mapData.disruptions.map((record) => (
                  <li
                    key={record.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-700">
                        {record.routeId} · {record.type}
                      </p>
                      <p className="text-slate-400">
                        {record.severity} · {record.durationMin} min ·{' '}
                        <span
                          className={
                            record.active
                              ? 'font-semibold text-red-600'
                              : 'text-slate-400'
                          }
                        >
                          {record.status}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDisruption({
                          ...record,
                          source: 'database',
                          active: true,
                        })
                      }
                      className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Show on map
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
              {mapData.disruptionNote}
            </p>
          </Card>
        </div>
      </div>

      <Card
        title="Route-by-time allocation display"
        subtitle="Latest optimizer result for every route and time window. Each cell shows baseline buses → recommended buses (change)."
        badge={
          <Badge tone="teal">
            Refreshed {formatDateTime(mapData.generatedAt)}
          </Badge>
        }
        padded={false}
      >
        <DataTable
          columns={matrixColumns}
          rows={mapData.routes}
          keyField="id"
          maxHeightClass="max-h-[440px]"
        />
        <div className="border-t border-slate-100 px-5 py-3 text-xs leading-relaxed text-slate-400">
          <p>
            Total buses per window (baseline → recommended):{' '}
            {windowTotals
              .map(
                (item) =>
                  `${WINDOW_SHORT[item.id] || item.label} ${item.baseline} → ${item.optimized}`,
              )
              .join(' · ')}
            . Latest stored recommendation comes from allocations.recommended_buses. Baseline
            comes from allocations.current_buses. Press <strong>Run optimizer &amp; refresh map</strong>{' '}
            to recalculate and refresh this display and the simulated buses.
          </p>
          <p className="mt-1">
            Capacity utilization is passengers served ÷ available capacity × 100. Waiting time is
            estimated as half the headway under regular service and random passenger arrivals.
            Actual waiting time depends on traffic, bunching and reliability.
          </p>
        </div>
      </Card>

      <Card
        title="Simulated buses on the map"
        subtitle={`${planBuses.length} buses assigned for ${currentWindow?.label || windowId} · ${
          plan === 'optimized' ? 'recommended' : 'baseline'
        } allocation. Every displayed bus moves along its assigned route path.`}
        badge={
          <Badge tone={plan === 'optimized' ? 'teal' : 'info'}>
            {plan === 'optimized' ? 'Recommended allocation' : 'Baseline allocation'}
          </Badge>
        }
        action={
          <select
            aria-label="Filter simulated buses by route"
            value={busRouteFilter}
            onChange={(event) => setBusRouteFilter(event.target.value)}
            className="input-field w-auto min-w-[180px] text-xs"
          >
            <option value="all">All routes ({planBuses.length})</option>
            {mapData.routes.map((route) => (
              <option key={route.id} value={route.id}>
                {route.code} · {route.name} ({simulatedCounts[route.id] ?? 0})
              </option>
            ))}
          </select>
        }
        padded={false}
      >
        <DataTable
          columns={busColumns}
          rows={busRows}
          keyField="key"
          maxHeightClass="max-h-[380px]"
          emptyText="No simulated buses match this filter."
        />
        <div className="border-t border-slate-100 px-5 py-3 text-xs leading-relaxed text-slate-400">
          <p>
            Bus numbers, capacities and status values come from the SQLite buses table. Available
            buses are assigned to routes for the selected window: {' '}
            {planBuses.length} displayed, {unassignedBuses.length} available spare buses not shown
            on the map, {mapData.fleet.maintenance} buses under maintenance not shown. In the
            recommended plan, buses with an amber marker ring and an{' '}
            <strong>Updated allocation</strong> badge are new or reassigned compared with the
            database route.
          </p>
          <p className="mt-1">
            Positions are simulated and move only along the ordered stop path of the assigned
            route. This is not GPS tracking and not live traffic information.
          </p>
        </div>
      </Card>

      <Card
        title="Data sources and simulation notes"
        subtitle={mapData.note}
        badge={<Badge tone="warning">Synthetic data · simulated demonstration</Badge>}
      >
        <div className="grid gap-4 text-xs leading-relaxed text-slate-500 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <p className="font-semibold text-slate-700">Routes &amp; stops</p>
            <p className="mt-1">
              {mapData.routes.length} routes and {mapData.stops.length} stops from SQLite routes,
              route_stops and bus_stops. Paths follow stop order. Coordinates are in the Pune
              demonstration area.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <p className="font-semibold text-slate-700">Connections</p>
            <p className="mt-1">
              {mapData.connections.length} stop-to-stop links from SQLite route_connections,
              including {mapData.connections.filter((item) => item.connectionType === 'shared').length}{' '}
              shared links. Travel times are estimates from the simulated network data.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <p className="font-semibold text-slate-700">Demand &amp; disruptions</p>
            <p className="mt-1">
              Stop demand uses simulated demand_history boarding and alighting counts. Disruptions
              come from the SQLite disruptions table. Local activation on this page is a demo and
              is not saved.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <p className="font-semibold text-slate-700">Simulated buses</p>
            <p className="mt-1">
              {mapData.fleet.totalBuses} buses in SQLite: {mapData.fleet.available} available (
              {mapData.fleet.onRouteCurrent} on route, {mapData.fleet.spareAvailable} spare) and{' '}
              {mapData.fleet.maintenance} under maintenance. No GPS or live tracking is used.
            </p>
          </div>
        </div>
        <p className="mt-4 text-xs text-slate-400">{mapData.dataNote}</p>
      </Card>
    </div>
  );
}

function LegendItem({ symbol, label, hint }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
      <span className="mt-0.5 flex h-7 w-9 shrink-0 items-center justify-center">{symbol}</span>
      <div>
        <p className="text-sm font-semibold text-slate-800">{label}</p>
        <p className="mt-0.5 text-xs leading-snug text-slate-500">{hint}</p>
      </div>
    </div>
  );
}
