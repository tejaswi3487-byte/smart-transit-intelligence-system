// Client-side fallback for the placeholder preview estimators.
// The Flask API has the same simple rules in backend/services/simulator.py.
// These estimates are for the prototype only.

import {
  FLEET_SUMMARY,
  SIMULATOR_RULES,
  crowdingByRoute,
  routeDemand,
  routes,
  routesById,
} from '../data/sampleData';

const MAX_READY_FLEET = 48;

function routeDemandFor(routeCode) {
  return routeDemand.find((item) => item.route === routeCode)?.predicted ?? 0;
}

export function localDisruptionPreview({
  type,
  routeCode,
  severity,
  durationMin,
  fleetSize,
  demandChangePct = 0,
  routeAvailability = 'Open',
}) {
  const route = routesById[routeCode];
  if (!route) return { error: 'Unknown route.' };

  const rules = SIMULATOR_RULES;
  const busesOnRouteNow = routes.reduce((sum, item) => sum + item.busesAssigned, 0);
  const readyFleetDefault = FLEET_SUMMARY.onRoute + FLEET_SUMMARY.available;

  let fleetReady =
    fleetSize === undefined || fleetSize === null || fleetSize === ''
      ? readyFleetDefault
      : Number(fleetSize);
  if (Number.isNaN(fleetReady)) return { error: 'Fleet size must be a number.' };
  fleetReady = Math.max(busesOnRouteNow, Math.min(Math.round(fleetReady), MAX_READY_FLEET));
  const spareBuses = Math.max(0, fleetReady - busesOnRouteNow);

  const availabilityDelay = rules.routeAvailabilityDelayMultiplier[routeAvailability] ?? 1;
  const availabilityPassengers =
    rules.routeAvailabilityPassengerFactor[routeAvailability] ?? 1;
  const demandChange = Math.max(-50, Math.min(Number(demandChangePct) || 0, 100));
  const demandMultiplier = 1 + demandChange / 100;

  const duration = Math.max(15, Math.min(Number(durationMin) || 60, 240));
  const multiplier = rules.severityMultiplier[severity] ?? 1;
  const demand = routeDemandFor(routeCode);

  const delayMin = Math.max(
    5,
    Math.round(
      rules.baseDelay[type] *
        multiplier *
        (0.6 + duration / 60) *
        availabilityDelay *
        Math.max(0.6, Math.min(demandMultiplier, 1.6)),
    ),
  );

  let affectedStops;
  if (routeAvailability === 'Closed') {
    affectedStops = route.stopIds.length;
  } else if (rules.singleVehicleTypes.includes(type)) {
    affectedStops = 1;
  } else {
    affectedStops = Math.max(1, Math.round(route.stopIds.length * 0.6));
  }

  const rawPassengers =
    demand *
    demandMultiplier *
    multiplier *
    (0.08 + duration / 600) *
    availabilityPassengers;
  const passengersAffected = Math.round(rawPassengers / 10) * 10;
  const wantedBuses = Math.min(4, Math.max(1, Math.round(passengersAffected / 600)));
  const extraBusesNeeded = Math.min(wantedBuses, spareBuses);

  let recommendation;
  if (routeAvailability === 'Closed') {
    recommendation = `Close ${route.code} for the affected window. Move its ${route.busesAssigned} buses to parallel routes and guide passengers to nearby stops.`;
  } else {
    recommendation = rules.actionByType[type];
    if (extraBusesNeeded < wantedBuses) {
      recommendation +=
        ' Only a limited number of spare buses is available at this fleet size, so also expect longer waits.';
    }
  }

  return {
    disruptionType: type,
    routeCode,
    routeName: route.name,
    severity,
    durationMin: duration,
    fleetSize: fleetReady,
    spareBusesAvailable: spareBuses,
    demandChangePct: Math.round(demandChange * 10) / 10,
    routeAvailability,
    delayMin,
    affectedStops,
    passengersAffected,
    extraBusesNeeded,
    extraBusesWanted: wantedBuses,
    recommendation,
    isPlaceholder: true,
    source: 'local',
  };
}

export function localWhatIfPreview({ routeCode, extraBuses, demandChangePct }) {
  const route = routesById[routeCode];
  if (!route) return { error: 'Unknown route.' };

  const rules = SIMULATOR_RULES;
  const extra = Math.max(0, Math.min(Number(extraBuses) || 0, 12));
  const changePct = Math.max(-50, Math.min(Number(demandChangePct) || 0, 100));

  const demand = routeDemandFor(routeCode);
  const crowding =
    crowdingByRoute.find((item) => item.route === routeCode)?.occupancyPct ?? 60;
  const busesNow = route.busesAssigned;
  const busesAfter = busesNow + extra;
  const distance = Math.round(route.distanceKm);
  const dailyMinutes = 18 * 60;

  const waitMinutes = (buses) => Math.round((2 * route.tripMinutes) / Math.max(buses, 1));
  const tripsPerDay = (buses) =>
    Math.round((buses * dailyMinutes) / (2 * route.tripMinutes));

  const demandAfter = Math.round(demand * (1 + changePct / 100));
  const occupancyAfter = Math.round(
    (crowding * (1 + changePct / 100) * busesNow) / busesAfter,
  );
  const tripsNow = tripsPerDay(busesNow);
  const tripsAfter = tripsPerDay(busesAfter);
  const servedNow = Math.min(demand, busesNow * rules.dailyCapacityPerBus);
  const servedAfter = Math.min(demandAfter, busesAfter * rules.dailyCapacityPerBus);
  const costNow = busesNow * distance * rules.costPerKm * 2;
  const costAfter = busesAfter * distance * rules.costPerKm * 2;

  return {
    routeCode,
    routeName: route.name,
    extraBuses: extra,
    demandChangePct: changePct,
    current: {
      buses: busesNow,
      waitMinutes: waitMinutes(busesNow),
      peakOccupancyPct: crowding,
      passengersServed: servedNow,
      tripsPerDay: tripsNow,
      dailyOperatingCost: costNow,
    },
    scenario: {
      buses: busesAfter,
      waitMinutes: waitMinutes(busesAfter),
      peakOccupancyPct: occupancyAfter,
      passengersServed: servedAfter,
      tripsPerDay: tripsAfter,
      dailyOperatingCost: costAfter,
    },
    unservedDemandNow: Math.max(0, demand - servedNow),
    unservedDemandScenario: Math.max(0, demandAfter - servedAfter),
    costChange: costAfter - costNow,
    isPlaceholder: true,
    source: 'local',
  };
}
