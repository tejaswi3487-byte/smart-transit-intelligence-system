// Interactive Leaflet map for the simulated transport network.
// Renders SQLite stop coordinates, route paths in route colours, stop-to-stop
// connections, demand/disruption stop markers and simulated buses that move
// only along their assigned route path. No GPS or live traffic is used.

import { useEffect, useMemo } from 'react';
import L from 'leaflet';
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip as LeafletTooltip,
  useMap,
} from 'react-leaflet';

const BUS_SVG =
  '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 11h16"/><path d="M7 17v2"/><path d="M17 17v2"/><path d="M7.5 14h.01"/><path d="M16.5 14h.01"/></svg>';

const busIconCache = new Map();

function getBusIcon(color, changed) {
  const key = `${color}|${changed ? 'changed' : 'same'}`;
  if (!busIconCache.has(key)) {
    busIconCache.set(
      key,
      L.divIcon({
        className: 'sim-bus-icon',
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:${color};border:2px solid #ffffff;box-shadow:${
          changed
            ? '0 0 0 3px #fbbf24, 0 2px 6px rgba(15,23,42,0.45)'
            : '0 2px 6px rgba(15,23,42,0.45)'
        };display:flex;align-items:center;justify-content:center;">${BUS_SVG}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14],
      }),
    );
  }
  return busIconCache.get(key);
}

function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return Number(value).toLocaleString('en-IN');
}

function buildPathCache(path) {
  const points = Array.isArray(path) ? path : [];
  const cumulative = [0];
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const dLat = points[index][0] - points[index - 1][0];
    const dLng = points[index][1] - points[index - 1][1];
    total += Math.sqrt(dLat * dLat + dLng * dLng);
    cumulative.push(total);
  }
  return { path: points, cumulative, total };
}

function pointOnPath(cache, progress) {
  if (!cache || !cache.path.length) return null;
  if (cache.path.length === 1 || cache.total <= 0) return cache.path[0];
  const target = Math.min(0.999999, Math.max(0, progress)) * cache.total;
  let index = 0;
  while (index < cache.cumulative.length - 2 && cache.cumulative[index + 1] < target) {
    index += 1;
  }
  const start = cache.cumulative[index];
  const end = cache.cumulative[index + 1];
  const fraction = end > start ? (target - start) / (end - start) : 0;
  const startPoint = cache.path[index];
  const endPoint = cache.path[index + 1];
  return [
    startPoint[0] + (endPoint[0] - startPoint[0]) * fraction,
    startPoint[1] + (endPoint[1] - startPoint[1]) * fraction,
  ];
}

function MapFocus({ route, allBounds, focusRequest }) {
  const map = useMap();
  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.mode === 'selected' && route?.path?.length > 1) {
      map.fitBounds(L.latLngBounds(route.path), { padding: [40, 40], maxZoom: 14 });
    } else if (allBounds?.length === 2) {
      map.fitBounds(L.latLngBounds(allBounds), { padding: [25, 25] });
    }
  }, [map, focusRequest, route, allBounds]);
  return null;
}

export default function NetworkMapView({
  routes = [],
  stops = [],
  connections = [],
  buses = [],
  selectedRouteId = null,
  selectedStopId = null,
  disruptedRouteIds = [],
  disruptedStopIds = new Set(),
  updatedRouteIds = [],
  showConnections = true,
  simTime = 0,
  onSelectRoute,
  onSelectStop,
  heightClass = 'h-[580px]',
  center = [18.54845, 73.85945],
  bounds = null,
  focusRequest = null,
}) {
  const routeById = useMemo(
    () => Object.fromEntries(routes.map((route) => [route.id, route])),
    [routes],
  );
  const pathCacheById = useMemo(
    () =>
      Object.fromEntries(
        routes.map((route) => [route.id, buildPathCache(route.path)]),
      ),
    [routes],
  );

  const busMarkers = useMemo(
    () =>
      buses
        .map((bus) => {
          const cache = pathCacheById[bus.assignedRouteId];
          if (!cache) return null;
          const direction = bus.direction === -1 ? -1 : 1;
          const raw = bus.phase + simTime * bus.speedPerSecond * direction;
          const progress = ((raw % 1) + 1) % 1;
          const position = pointOnPath(cache, progress);
          return position ? { bus, position } : null;
        })
        .filter(Boolean),
    [buses, pathCacheById, simTime],
  );

  const selectedRoute = selectedRouteId ? routeById[selectedRouteId] : null;

  return (
    <div
      className={`relative z-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${heightClass}`}
    >
      <MapContainer
        center={center}
        zoom={12}
        scrollWheelZoom
        className="h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <MapFocus
          route={selectedRoute}
          allBounds={bounds}
          focusRequest={focusRequest}
        />

        {/* Stop-to-stop connections from SQLite route_connections */}
        {showConnections &&
          connections.map((connection) => (
            <Polyline
              key={connection.id}
              positions={[
                [connection.from.lat, connection.from.lng],
                [connection.to.lat, connection.to.lng],
              ]}
              pathOptions={{
                color: '#64748b',
                weight: 2,
                opacity: selectedRouteId ? 0.28 : 0.62,
                dashArray: '4 6',
              }}
            >
              <LeafletTooltip sticky>
                {`Connection: ${connection.fromName} → ${connection.toName} · ${connection.distanceKm} km · ${connection.travelMinutes} min${
                  connection.routeIds?.length
                    ? ` · ${connection.routeIds.join(', ')}`
                    : ''
                }`}
              </LeafletTooltip>
            </Polyline>
          ))}

        {/* Route paths follow ordered stop coordinates */}
        {routes.map((route) => {
          const selected = route.id === selectedRouteId;
          const disrupted = disruptedRouteIds.includes(route.id);
          const updated = updatedRouteIds.includes(route.id);
          const dimmed = Boolean(selectedRouteId) && !selected;
          return (
            <RouteLayer
              key={route.id}
              route={route}
              selected={selected}
              disrupted={disrupted}
              updated={updated}
              dimmed={dimmed}
              onSelectRoute={onSelectRoute}
            />
          );
        })}

        {/* Stop markers: green normal, orange high demand, red disrupted area */}
        {stops.map((stop) => {
          const disrupted = disruptedStopIds.has(stop.id);
          const high = stop.demandLevel === 'high';
          const selected = stop.id === selectedStopId;
          const fill = disrupted ? '#dc2626' : high ? '#f97316' : '#16a34a';
          const baseRadius = disrupted ? 9 : high ? 8 : 6;
          return (
            <CircleMarker
              key={stop.id}
              center={[stop.lat, stop.lng]}
              radius={selected ? baseRadius + 2 : baseRadius}
              pathOptions={{
                color: selected ? '#0f172a' : '#ffffff',
                weight: selected ? 3 : 1.5,
                fillColor: fill,
                fillOpacity: 0.96,
              }}
              eventHandlers={{ click: () => onSelectStop?.(stop.id) }}
            >
              <LeafletTooltip direction="top" offset={[0, -6]}>
                {`${stop.name}${disrupted ? ' · disrupted (simulated)' : high ? ' · high demand' : ' · normal demand'}`}
              </LeafletTooltip>
              <Popup maxWidth={290} minWidth={230}>
                <StopPopup stop={stop} disrupted={disrupted} />
              </Popup>
            </CircleMarker>
          );
        })}

        {/* Simulated buses, always positioned on their assigned route path */}
        {busMarkers.map(({ bus, position }) => (
          <Marker
            key={`${bus.window}-${bus.plan}-${bus.busId}`}
            position={position}
            icon={getBusIcon(bus.routeColor, bus.isChangedAllocation)}
            zIndexOffset={bus.isChangedAllocation ? 500 : 300}
            eventHandlers={{ click: () => onSelectRoute?.(bus.assignedRouteId) }}
          >
            <LeafletTooltip direction="top" offset={[0, -14]}>
              <div className="text-xs leading-snug">
                <p className="font-semibold text-slate-900">{bus.busNumber}</p>
                <p>
                  {bus.assignedRouteCode} · {bus.assignedRouteName}
                </p>
                <p>Capacity: {bus.capacity} seats</p>
                <p>
                  Status: {bus.status} · {bus.allocationStatus}
                </p>
                <p className="text-slate-500">Simulated position on route path</p>
              </div>
            </LeafletTooltip>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}

function RouteLayer({ route, selected, disrupted, updated, dimmed, onSelectRoute }) {
  const path = route.path || [];
  if (path.length < 2) return null;
  return (
    <>
      {updated && (
        <Polyline
          positions={path}
          interactive={false}
          pathOptions={{ color: '#f59e0b', weight: 10, opacity: selected ? 0.6 : 0.38 }}
        />
      )}
      <Polyline
        positions={path}
        pathOptions={{
          color: route.color,
          weight: selected ? 6 : 4,
          opacity: selected ? 1 : dimmed ? 0.22 : 0.82,
        }}
        eventHandlers={{ click: () => onSelectRoute?.(route.id) }}
      >
        <LeafletTooltip sticky>
          {`${route.code} · ${route.name} · ${route.stopCount} stops · ${route.tripMinutes} min one way`}
        </LeafletTooltip>
      </Polyline>
      {disrupted && (
        <Polyline
          positions={path}
          pathOptions={{
            color: '#dc2626',
            weight: selected ? 9 : 7,
            opacity: 0.8,
            dashArray: '10 8',
          }}
          eventHandlers={{ click: () => onSelectRoute?.(route.id) }}
        >
          <LeafletTooltip sticky>{`${route.code} · disrupted route (simulated)`}</LeafletTooltip>
        </Polyline>
      )}
    </>
  );
}

function StopPopup({ stop, disrupted }) {
  return (
    <div className="space-y-1 text-xs text-slate-700">
      <p className="text-sm font-semibold text-slate-900">{stop.name}</p>
      <p>
        <span className="font-semibold text-slate-800">Routes:</span>{' '}
        {stop.routeIds?.join(' · ') || '—'}
      </p>
      <p>
        <span className="font-semibold text-slate-800">Estimated demand:</span>{' '}
        {formatNumber(stop.estimatedDailyBoardings)} boardings/day
        {stop.demandLevel === 'high' ? ' (high)' : ' (normal)'}
        {disrupted ? ' · disrupted area' : ''}
      </p>
      <p>
        <span className="font-semibold text-slate-800">Boarding / alighting:</span>{' '}
        {formatNumber(stop.estimatedDailyBoardings)} /{' '}
        {formatNumber(stop.estimatedDailyAlightings)} per day
        {stop.sampleDays ? ` (${stop.sampleDays} simulated days)` : ''}
      </p>
      <div>
        <p className="font-semibold text-slate-800">Route connections:</p>
        {stop.connections?.length ? (
          <ul className="mt-0.5 space-y-0.5">
            {stop.connections.map((connection) => (
              <li key={`${connection.stopId}-${connection.travelMinutes}`}>
                {connection.stopName} · {connection.travelMinutes} min
                {connection.routeIds?.length
                  ? ` · ${connection.routeIds.join(', ')}`
                  : ''}
              </li>
            ))}
          </ul>
        ) : (
          <p>No direct connections.</p>
        )}
      </div>
    </div>
  );
}
