// Leaflet map with OpenStreetMap tiles.
// Two modes:
// 1) highlightedRouteId set: other routes are thin grey lines; the selected
//    route is highlighted in blue with teal stop markers.
// 2) routeColorById set (no highlighted route): every route is drawn in its own
//    colour with an optional hover tooltip (used by the allocation map).

import { useMemo } from 'react';
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  Tooltip as LeafletTooltip,
} from 'react-leaflet';
import { CITY_CENTER } from '../data/sampleData';

export default function MapView({
  routes = [],
  stopsById = {},
  highlightedRouteId = null,
  heightClass = 'h-[420px]',
  zoom = 12,
  routeColorById = null,
  routeInfoById = null,
}) {
  const highlightedRoute = routes.find((route) => route.id === highlightedRouteId) || null;

  const highlightedStops = useMemo(() => {
    if (!highlightedRoute) return [];
    return highlightedRoute.stopIds.map((id) => stopsById[id]).filter(Boolean);
  }, [highlightedRoute, stopsById]);

  const otherRoutes = useMemo(() => {
    const colored = Boolean(routeColorById);
    return routes
      .filter((route) => route.id !== highlightedRouteId)
      .map((route) => ({
        id: route.id,
        positions: route.stopIds
          .map((id) => stopsById[id])
          .filter(Boolean)
          .map((stop) => [stop.lat, stop.lng]),
        color: routeColorById?.[route.id] || '#94a3b8',
        weight: colored ? 4 : 2,
        opacity: colored ? 0.85 : 0.5,
        info: routeInfoById?.[route.id] || '',
      }));
  }, [routes, stopsById, highlightedRouteId, routeColorById, routeInfoById]);

  const highlightedPositions = highlightedStops.map((stop) => [stop.lat, stop.lng]);
  const center = highlightedStops.length
    ? [highlightedStops[0].lat, highlightedStops[0].lng]
    : CITY_CENTER;

  return (
    <div
      className={`relative z-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${heightClass}`}
    >
      <MapContainer
        key={highlightedRouteId || 'all-routes'}
        center={center}
        zoom={zoom}
        scrollWheelZoom={false}
        className="h-full w-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {otherRoutes.map((route) => (
          <Polyline
            key={route.id}
            positions={route.positions}
            pathOptions={{ color: route.color, weight: route.weight, opacity: route.opacity }}
          >
            {route.info && <LeafletTooltip sticky>{route.info}</LeafletTooltip>}
          </Polyline>
        ))}

        {highlightedRoute && highlightedPositions.length > 0 && (
          <>
            <Polyline
              positions={highlightedPositions}
              pathOptions={{ color: '#2563eb', weight: 4, opacity: 0.9 }}
            />
            {highlightedStops.map((stop, index) => (
              <CircleMarker
                key={stop.id}
                center={[stop.lat, stop.lng]}
                radius={7}
                pathOptions={{
                  color: '#ffffff',
                  weight: 2,
                  fillColor: '#0d9488',
                  fillOpacity: 1,
                }}
              >
                <LeafletTooltip direction="top" offset={[0, -6]}>
                  {`${index + 1}. ${stop.name}`}
                </LeafletTooltip>
                <Popup>
                  <div className="space-y-0.5 text-sm">
                    <p className="font-semibold text-slate-900">{stop.name}</p>
                    <p className="text-xs text-slate-500">
                      Stop {index + 1} on {highlightedRoute.code}
                    </p>
                    <p className="text-xs text-slate-500">
                      Daily boardings: {stop.dailyBoardings.toLocaleString('en-IN')}
                    </p>
                    <p className="text-xs text-slate-500">
                      Shelter: {stop.hasShelter ? 'Yes' : 'No'}
                    </p>
                  </div>
                </Popup>
              </CircleMarker>
            ))}
          </>
        )}
      </MapContainer>
    </div>
  );
}
