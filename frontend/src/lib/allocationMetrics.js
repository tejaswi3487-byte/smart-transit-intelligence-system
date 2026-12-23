// Allocation comparison helpers (before vs after optimization).
// Mirrors backend/services/baseline_allocator.py so the dashboard and the API
// show the same numbers.

import {
  FLEET_SUMMARY,
  SERVICE_WINDOWS,
  routeDemand,
  routesById,
} from '../data/sampleData';

// Sample assumption: one bus can serve about 640 passenger-trips per day.
export const DAILY_CAPACITY_PER_BUS = 640;

// Ready-for-service fleet = buses on route + available spare buses (42 in sample).
export const READY_FLEET_BUSES = FLEET_SUMMARY.onRoute + FLEET_SUMMARY.available;

// Metric definitions:
// - Expected average wait = demand-weighted average of tripMinutes / buses.
//   (Round-trip headway is 2 x tripMinutes / buses; a passenger waits half of it.)
// - Vehicle utilisation = buses in service / ready-for-service buses.
// - Passengers served = sum of min(predicted demand, buses x daily capacity).
export function evaluateAllocation(busesByRoute) {
  let totalDemand = 0;
  let weightedWait = 0;
  let passengersServed = 0;
  let busesInService = 0;

  routeDemand.forEach(({ route, predicted }) => {
    const routeInfo = routesById[route];
    const buses = Math.max(0, Number(busesByRoute[route]) || 0);
    busesInService += buses;
    totalDemand += predicted;

    const wait = buses > 0 ? routeInfo.tripMinutes / buses : routeInfo.tripMinutes;
    weightedWait += predicted * wait;
    passengersServed += Math.min(predicted, buses * DAILY_CAPACITY_PER_BUS);
  });

  return {
    busesInService,
    avgWaitMinutes: totalDemand ? Math.round((weightedWait / totalDemand) * 10) / 10 : 0,
    fleetUtilizationPct: Math.round((busesInService / READY_FLEET_BUSES) * 100),
    passengersServed,
    unservedDemand: totalDemand - passengersServed,
  };
}

// Sample rule for the route-by-time table: buses active in a window scale with
// the window's share of daily demand (largest window = all recommended buses),
// with at least 1 bus in every window. The optimizer will compute this per
// window in the next phase.
export function busesForWindow(buses, windowShare) {
  const maxShare = Math.max(...SERVICE_WINDOWS.map((window) => window.share));
  return Math.max(1, Math.round((buses * windowShare) / maxShare));
}
