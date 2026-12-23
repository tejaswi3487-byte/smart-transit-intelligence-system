// Passenger route explorer: pick a route, see it on the map and read its stops.

import { useEffect, useState } from 'react';
import Badge from '../../components/Badge';
import Card from '../../components/Card';
import MapView from '../../components/MapView';
import PageHeader from '../../components/PageHeader';
import { apiRequest } from '../../lib/api';
import { routes as sampleRoutes, stopsById as sampleStopsById } from '../../data/sampleData';

export default function PortalRoutes() {
  const [routes, setRoutes] = useState(sampleRoutes);
  const [stopsById, setStopsById] = useState(sampleStopsById);
  const [selectedRouteId, setSelectedRouteId] = useState(sampleRoutes[0]?.id);

  useEffect(() => {
    let active = true;
    Promise.all([apiRequest('/routes'), apiRequest('/stops')])
      .then(([routeData, stopData]) => {
        if (!active) return;
        const nextRoutes = routeData.routes || sampleRoutes;
        const nextStops = {};
        for (const stop of stopData.stops || []) {
          nextStops[stop.id] = stop;
        }
        setRoutes(nextRoutes);
        setStopsById(Object.keys(nextStops).length ? nextStops : sampleStopsById);
        if (nextRoutes.length) setSelectedRouteId(nextRoutes[0].id);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const selectedRoute = routes.find((route) => route.id === selectedRouteId) || routes[0];
  const routeStops = selectedRoute?.stopIds?.map((id) => stopsById[id]).filter(Boolean) || [];

  const headway = Math.round((2 * selectedRoute.tripMinutes) / Math.max(selectedRoute.busesAssigned, 1));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Routes & Stops"
        description="Choose a route to see its path on the map and all stops in travel order."
        badge={
          <Badge tone="teal">
            {routes.length} routes · {Object.keys(stopsById).length} stops
          </Badge>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Choose a route" subtitle="Tap a route to see its details">
          <div className="thin-scroll max-h-[540px] space-y-2 overflow-y-auto pr-1">
            {routes.map((route) => {
              const isSelected = route.id === selectedRouteId;
              return (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => setSelectedRouteId(route.id)}
                  className={`w-full rounded-xl border px-4 py-3 text-left transition ${
                    isSelected
                      ? 'border-brand-300 bg-brand-50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-bold uppercase tracking-wide ${
                        isSelected ? 'text-brand-700' : 'text-slate-500'
                      }`}
                    >
                      {route.code}
                    </span>
                    <span className="text-xs text-slate-400">
                      {route.stopIds.length} stops
                    </span>
                  </div>
                  <p
                    className={`mt-0.5 text-sm font-semibold ${
                      isSelected ? 'text-brand-900' : 'text-slate-800'
                    }`}
                  >
                    {route.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    About {route.tripMinutes} min end to end
                  </p>
                </button>
              );
            })}
          </div>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <Card
            title={`${selectedRoute.code} · ${selectedRoute.name}`}
            subtitle="Route on OpenStreetMap · tap a stop marker for details"
            padded={false}
            bodyClassName="p-3"
          >
            <MapView
              routes={routes}
              stopsById={stopsById}
              highlightedRouteId={selectedRoute.id}
              heightClass="h-[320px]"
            />
          </Card>

          <Card
            title="Route details"
            subtitle={`${routeStops.length} stops in travel order`}
          >
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">Distance</dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                  {selectedRoute.distanceKm} km
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">Trip time</dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                  {selectedRoute.tripMinutes} min
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">Buses</dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                  {selectedRoute.busesAssigned}
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">Frequency</dt>
                <dd className="mt-0.5 text-sm font-semibold text-slate-900">
                  Every ~{headway} min
                </dd>
              </div>
            </dl>

            <ol className="relative mt-5 space-y-0 border-l-2 border-dashed border-teal-200">
              {routeStops.map((stop, index) => (
                <li key={stop.id} className="relative flex items-center gap-3 pb-4 pl-6 last:pb-0">
                  <span className="absolute -left-[13px] flex h-6 w-6 items-center justify-center rounded-full border-2 border-teal-400 bg-white text-[10px] font-bold text-teal-700">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 text-sm font-medium text-slate-800">
                    {stop.name}
                  </span>
                  {stop.hasShelter && (
                    <Badge tone="teal">Shelter</Badge>
                  )}
                </li>
              ))}
            </ol>

            <p className="mt-4 text-xs text-slate-400">
              Frequency is a sample estimate. Live bus positions are not available in this prototype.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
