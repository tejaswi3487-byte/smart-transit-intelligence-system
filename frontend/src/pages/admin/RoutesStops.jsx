// Routes & bus stops page: interactive map, route list and stop tables.

import { useEffect, useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import Badge from '../../components/Badge';
import Card from '../../components/Card';
import DataTable from '../../components/DataTable';
import MapView from '../../components/MapView';
import PageHeader from '../../components/PageHeader';
import { apiRequest } from '../../lib/api';
import { routes as sampleRoutes, stops as sampleStops, stopsById as sampleStopsById } from '../../data/sampleData';
import { formatNumber } from '../../lib/format';
import { buildRouteConnections } from '../../lib/network';

export default function RoutesStops() {
  const [routes, setRoutes] = useState(sampleRoutes);
  const [stops, setStops] = useState(sampleStops);
  const [stopsById, setStopsById] = useState(sampleStopsById);
  const [selectedRouteId, setSelectedRouteId] = useState(sampleRoutes[0]?.id);

  useEffect(() => {
    let active = true;
    Promise.all([apiRequest('/routes'), apiRequest('/stops')])
      .then(([routeData, stopData]) => {
        if (!active) return;
        const nextRoutes = routeData.routes || sampleRoutes;
        const nextStops = stopData.stops || sampleStops;
        const nextStopsById = {};
        for (const stop of nextStops) nextStopsById[stop.id] = stop;
        setRoutes(nextRoutes);
        setStops(nextStops);
        setStopsById(Object.keys(nextStopsById).length ? nextStopsById : sampleStopsById);
        if (nextRoutes.length) setSelectedRouteId(nextRoutes[0].id);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const selectedRoute = routes.find((route) => route.id === selectedRouteId) || routes[0];
  const routeStops = selectedRoute.stopIds
    .map((id) => stopsById[id])
    .filter(Boolean)
    .map((stop, index) => ({ ...stop, order: index + 1 }));

  const routesByStop = useMemo(() => {
    const map = {};
    routes.forEach((route) => {
      route.stopIds.forEach((stopId) => {
        map[stopId] = [...(map[stopId] || []), route.code];
      });
    });
    return map;
  }, [routes]);

  const interchangeCount = useMemo(
    () => Object.values(routesByStop).filter((codes) => codes.length >= 2).length,
    [routesByStop],
  );

  // Stop-to-stop connections (graph edges) of the selected route.
  const connectionRows = useMemo(
    () => buildRouteConnections(selectedRoute, stopsById, routes),
    [selectedRoute],
  );

  const summaryItems = [
    { label: 'Distance', value: `${selectedRoute.distanceKm} km` },
    { label: 'Trip time', value: `${selectedRoute.tripMinutes} min` },
    { label: 'Buses assigned', value: selectedRoute.busesAssigned },
    { label: 'Bus stops', value: selectedRoute.stopIds.length },
  ];

  const routeColumns = [
    {
      key: 'code',
      header: 'Route',
      render: (row) => <Badge tone="info">{row.code}</Badge>,
    },
    {
      key: 'name',
      header: 'Route name',
      render: (row) => <span className="whitespace-nowrap font-medium text-slate-800">{row.name}</span>,
    },
    {
      key: 'stops',
      header: 'Stops',
      align: 'right',
      render: (row) => row.stopIds.length,
    },
    {
      key: 'distanceKm',
      header: 'Distance',
      align: 'right',
      render: (row) => `${row.distanceKm} km`,
    },
    {
      key: 'tripMinutes',
      header: 'Trip time',
      align: 'right',
      render: (row) => `${row.tripMinutes} min`,
    },
    {
      key: 'busesAssigned',
      header: 'Buses',
      align: 'right',
      render: (row) => row.busesAssigned,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge tone="success" dot>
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
          onClick={() => setSelectedRouteId(row.id)}
          className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            row.id === selectedRouteId
              ? 'bg-brand-600 text-white'
              : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          {row.id === selectedRouteId ? 'Shown on map' : 'View on map'}
        </button>
      ),
    },
  ];

  const stopColumns = [
    {
      key: 'order',
      header: '#',
      render: (row) => (
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-teal-50 text-xs font-bold text-teal-700">
          {row.order}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'Stop name',
      render: (row) => <span className="font-medium text-slate-800">{row.name}</span>,
    },
    {
      key: 'dailyBoardings',
      header: 'Daily boardings',
      align: 'right',
      render: (row) => formatNumber(row.dailyBoardings),
    },
    {
      key: 'hasShelter',
      header: 'Shelter',
      render: (row) => (
        <Badge tone={row.hasShelter ? 'success' : 'neutral'}>{row.hasShelter ? 'Yes' : 'No'}</Badge>
      ),
    },
    {
      key: 'serving',
      header: 'Routes at this stop',
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-slate-500">
          {(routesByStop[row.id] || []).join(' · ') || '—'}
        </span>
      ),
    },
  ];

  const connectionColumns = [
    {
      key: 'segment',
      header: 'Connection',
      render: (row) => (
        <span className="whitespace-nowrap font-medium text-slate-800">
          {row.fromName} → {row.toName}
        </span>
      ),
    },
    {
      key: 'distanceKm',
      header: 'Distance',
      align: 'right',
      render: (row) => `${row.distanceKm} km`,
    },
    {
      key: 'travelMinutes',
      header: 'Estimated travel time',
      align: 'right',
      render: (row) => <span className="font-semibold text-slate-900">{row.travelMinutes} min</span>,
    },
    {
      key: 'sharedRoutes',
      header: 'Routes using this connection',
      render: (row) => (
        <span className="whitespace-nowrap text-xs text-slate-500">
          {row.sharedRoutes.join(' · ') || '—'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Routes & Bus Stops"
        description="Explore every bus route and its stops. Select a route to see it on the map and its stop-to-stop connections."
        badge={
          <Badge tone="teal">
            {routes.length} routes · {stops.length} stops · {interchangeCount} interchange stops
          </Badge>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card
          className="lg:col-span-2"
          title={`${selectedRoute.code} · ${selectedRoute.name}`}
          subtitle="Selected route on OpenStreetMap"
          padded={false}
          bodyClassName="p-3"
        >
          <MapView
            routes={routes}
            stopsById={stopsById}
            highlightedRouteId={selectedRoute.id}
            heightClass="h-[430px]"
          />
        </Card>

        <Card title="Route details" subtitle="Tap a route to update the map and stops">
          <div className="thin-scroll max-h-[210px] space-y-1.5 overflow-y-auto pr-1">
            {routes.map((route) => (
              <button
                key={route.id}
                type="button"
                onClick={() => setSelectedRouteId(route.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${
                  route.id === selectedRouteId
                    ? 'border-brand-300 bg-brand-50 text-brand-800'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="min-w-0">
                  <span className="block text-xs font-semibold uppercase tracking-wide">
                    {route.code}
                  </span>
                  <span className="block truncate text-xs text-slate-500">{route.name}</span>
                </span>
                <span className="shrink-0 text-xs text-slate-500">{route.busesAssigned} buses</span>
              </button>
            ))}
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-sm">
            {summaryItems.map((item) => (
              <div key={item.label} className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">{item.label}</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{item.value}</dd>
              </div>
            ))}
          </dl>

          <ol className="thin-scroll mt-4 max-h-[220px] space-y-2 overflow-y-auto border-t border-slate-100 pt-4">
            {routeStops.map((stop) => (
              <li key={stop.id} className="flex items-center gap-3 text-sm">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-bold text-teal-700">
                  {stop.order}
                </span>
                <span className="min-w-0 flex-1 truncate text-slate-700">{stop.name}</span>
                <span className="shrink-0 text-xs text-slate-400">
                  {formatNumber(stop.dailyBoardings)}/day
                </span>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <Card
        title={`Bus stops on ${selectedRoute.code}`}
        subtitle={`${routeStops.length} stops in travel order`}
        padded={false}
        action={<MapPin className="h-5 w-5 text-teal-500" />}
      >
        <DataTable columns={stopColumns} rows={routeStops} keyField="id" />
      </Card>

      <Card
        title={`Network connections on ${selectedRoute.code}`}
        subtitle="Graph model: stops are nodes, direct stop-to-stop links are edges with estimated travel time"
        padded={false}
        action={<MapPin className="h-5 w-5 text-teal-500" />}
      >
        <DataTable
          columns={connectionColumns}
          rows={connectionRows}
          keyField="key"
          emptyText="No stop-to-stop connections for this route."
        />
        <p className="border-t border-slate-100 px-5 py-3 text-xs leading-relaxed text-slate-400">
          Travel time is a sample estimate: route trip time split by stop-to-stop distance,
          minimum 2 minutes per link. Shared stops (interchange stops) connect routes in the
          graph. Planned table for the next stage: route_connections.
        </p>
      </Card>

      <Card
        title="All routes"
        subtitle="Use “View on map” to highlight a route above"
        padded={false}
      >
        <DataTable columns={routeColumns} rows={routes} keyField="id" />
      </Card>
    </div>
  );
}
