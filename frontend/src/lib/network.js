// Stop network helpers for the Routes & Bus Stops page.
// Mirrors backend/services/network.py:
// - nodes are bus stops
// - edges are direct links between consecutive stops on a route
// - travel time is estimated from route trip time and stop-to-stop distance

import { stopsById as defaultStopsById } from '../data/sampleData';

const EARTH_RADIUS_KM = 6371;
const MIN_SEGMENT_MINUTES = 2;

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

export function haversineKm(first, second) {
  const dLat = toRadians(second.lat - first.lat);
  const dLng = toRadians(second.lng - first.lng);
  const lat1 = toRadians(first.lat);
  const lat2 = toRadians(second.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

// Ordered stop-to-stop connections for one route, with estimated travel time.
export function buildRouteConnections(route, stopsById = defaultStopsById, routes = []) {
  const stops = route.stopIds.map((id) => stopsById[id]).filter(Boolean);
  if (stops.length < 2) return [];

  const distances = stops
    .slice(0, -1)
    .map((stop, index) => haversineKm(stop, stops[index + 1]));
  const totalDistance = distances.reduce((sum, value) => sum + value, 0) || 1;

  return distances.map((distance, index) => {
    const from = stops[index];
    const to = stops[index + 1];
    const sharedRoutes = routes
      .filter((item) => item.stopIds.includes(from.id) && item.stopIds.includes(to.id))
      .map((item) => item.code);

    return {
      key: `${from.id}-${to.id}`,
      fromName: from.name,
      toName: to.name,
      distanceKm: Math.round(distance * 100) / 100,
      travelMinutes: Math.max(
        MIN_SEGMENT_MINUTES,
        Math.round((route.tripMinutes * distance) / totalDistance),
      ),
      sharedRoutes,
    };
  });
}
