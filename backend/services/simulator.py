"""Placeholder preview rules for the Disruption Simulator and What-if Analysis.

These rules are simple hand-written estimates for the UI prototype.
The final system will replace them with the forecasting model, the PuLP
allocation model and a transport simulation.

Requirement 7 support: a simulation can change
- fleet size available for service (fleet_size),
- peak-hour demand (demand_change_pct),
- route availability (Open / Partially blocked / Closed).
"""

from sample_data import CROWDING_BY_ROUTE, ROUTES, ROUTE_DEMAND

BASE_DELAY_MINUTES = {
    "Road closure": 12,
    "Heavy rain / waterlogging": 8,
    "Bus breakdown": 6,
    "Traffic jam": 10,
    "Festival / event": 7,
    "Accident": 14,
}

SEVERITY_MULTIPLIER = {"Low": 0.7, "Medium": 1.0, "High": 1.4}

SINGLE_VEHICLE_TYPES = {"Bus breakdown", "Accident"}

ROUTE_AVAILABILITY_MULTIPLIER = {
    "Open": 1.0,
    "Partially blocked": 1.25,
    "Closed": 1.6,
}

ROUTE_AVAILABILITY_PASSENGER_FACTOR = {
    "Open": 1.0,
    "Partially blocked": 1.15,
    "Closed": 1.35,
}

ACTION_BY_TYPE = {
    "Road closure": "Reroute affected trips through the nearest alternate corridor and add spare buses at the diversion points.",
    "Heavy rain / waterlogging": "Add 10 minutes of running time per trip and deploy spare buses on low-lying sections.",
    "Bus breakdown": "Send the nearest spare bus from the depot and shift waiting passengers to the next trip.",
    "Traffic jam": "Shorten the turnaround time and add one spare bus at the busiest stop.",
    "Festival / event": "Add two extra trips before and after the event and increase frequency on the corridor.",
    "Accident": "Divert trips away from the incident spot and alert the depot supervisor.",
}

# Sample assumption: one bus can serve about 640 passenger trips per day.
DAILY_CAPACITY_PER_BUS = 640
# Sample assumption: operating cost in rupees per km (round trip, per day).
COST_PER_KM = 46

# Buses on route today (31) and buses ready for service in the sample fleet (42).
BUSES_ON_ROUTE_NOW = sum(route["busesAssigned"] for route in ROUTES)
SPARE_BUSES_NOW = 11
DEFAULT_READY_FLEET = BUSES_ON_ROUTE_NOW + SPARE_BUSES_NOW
MAX_READY_FLEET = 48


def preview_disruption(
    disruption_type,
    route_code,
    severity,
    duration_min,
    fleet_size=None,
    demand_change_pct=0.0,
    route_availability="Open",
):
    """Return a simple placeholder impact estimate for one disruption."""
    route = next((r for r in ROUTES if r["id"] == route_code), None)
    if route is None:
        return {"error": "Unknown route."}
    if disruption_type not in BASE_DELAY_MINUTES:
        return {"error": "Unknown disruption type."}
    if severity not in SEVERITY_MULTIPLIER:
        return {"error": "Severity must be Low, Medium or High."}
    if route_availability not in ROUTE_AVAILABILITY_MULTIPLIER:
        return {"error": "Route availability must be Open, Partially blocked or Closed."}

    try:
        demand_change_pct = max(-50.0, min(float(demand_change_pct), 100.0))
    except (TypeError, ValueError):
        return {"error": "demandChangePct must be a number."}

    if fleet_size is None:
        fleet_size = DEFAULT_READY_FLEET
    try:
        fleet_size = int(fleet_size)
    except (TypeError, ValueError):
        return {"error": "fleetSize must be a whole number."}
    fleet_size = max(BUSES_ON_ROUTE_NOW, min(fleet_size, MAX_READY_FLEET))
    spare_buses = max(0, fleet_size - BUSES_ON_ROUTE_NOW)

    duration_min = max(15, min(int(duration_min), 240))
    demand = next(
        (r["predicted"] for r in ROUTE_DEMAND if r["route"] == route_code), 0
    )
    multiplier = SEVERITY_MULTIPLIER[severity]
    demand_multiplier = 1 + demand_change_pct / 100.0

    delay_min = max(
        5,
        round(
            BASE_DELAY_MINUTES[disruption_type]
            * multiplier
            * (0.6 + duration_min / 60.0)
            * ROUTE_AVAILABILITY_MULTIPLIER[route_availability]
            * max(0.6, min(demand_multiplier, 1.6))
        ),
    )

    if route_availability == "Closed":
        affected_stops = len(route["stopIds"])
    elif disruption_type in SINGLE_VEHICLE_TYPES:
        affected_stops = 1
    else:
        affected_stops = max(1, round(len(route["stopIds"]) * 0.6))

    raw_passengers = (
        demand
        * demand_multiplier
        * multiplier
        * (0.08 + duration_min / 600.0)
        * ROUTE_AVAILABILITY_PASSENGER_FACTOR[route_availability]
    )
    passengers_affected = int(round(raw_passengers / 10.0) * 10)
    wanted_buses = min(4, max(1, round(passengers_affected / 600)))
    extra_buses_needed = min(wanted_buses, spare_buses)

    if route_availability == "Closed":
        recommendation = (
            f"Close {route['code']} for the affected window. Move its "
            f"{route['busesAssigned']} buses to parallel routes and guide passengers "
            "to nearby stops."
        )
    else:
        recommendation = ACTION_BY_TYPE[disruption_type]
        if extra_buses_needed < wanted_buses:
            recommendation += (
                " Only a limited number of spare buses is available at this fleet size, "
                "so also expect longer waits."
            )

    return {
        "disruptionType": disruption_type,
        "routeCode": route_code,
        "routeName": route["name"],
        "severity": severity,
        "durationMin": duration_min,
        "fleetSize": fleet_size,
        "spareBusesAvailable": spare_buses,
        "demandChangePct": round(demand_change_pct, 1),
        "routeAvailability": route_availability,
        "delayMin": delay_min,
        "affectedStops": affected_stops,
        "passengersAffected": passengers_affected,
        "extraBusesNeeded": extra_buses_needed,
        "extraBusesWanted": wanted_buses,
        "recommendation": recommendation,
    }


def preview_what_if(route_code, extra_buses, demand_change_pct):
    """Return a simple placeholder before/after comparison for one scenario."""
    route = next((r for r in ROUTES if r["id"] == route_code), None)
    if route is None:
        return {"error": "Unknown route."}

    extra_buses = max(0, min(int(extra_buses), 12))
    try:
        demand_change_pct = max(-50.0, min(float(demand_change_pct), 100.0))
    except (TypeError, ValueError):
        return {"error": "demandChangePct must be a number."}

    demand = next(
        (r["predicted"] for r in ROUTE_DEMAND if r["route"] == route_code), 0
    )
    crowding = next(
        (c["occupancyPct"] for c in CROWDING_BY_ROUTE if c["route"] == route_code),
        60,
    )

    buses_now = route["busesAssigned"]
    buses_after = buses_now + extra_buses
    distance = round(route["distanceKm"])
    daily_hours_minutes = 18 * 60

    def wait_minutes(buses):
        return round((2 * route["tripMinutes"]) / max(buses, 1))

    def trips_per_day(buses):
        return round(buses * daily_hours_minutes / (2 * route["tripMinutes"]))

    demand_after = round(demand * (1 + demand_change_pct / 100.0))
    occupancy_after = round(
        crowding * (1 + demand_change_pct / 100.0) * buses_now / buses_after
    )
    trips_now = trips_per_day(buses_now)
    trips_after = trips_per_day(buses_after)
    served_now = min(demand, buses_now * DAILY_CAPACITY_PER_BUS)
    served_after = min(demand_after, buses_after * DAILY_CAPACITY_PER_BUS)
    cost_now = buses_now * distance * COST_PER_KM * 2
    cost_after = buses_after * distance * COST_PER_KM * 2

    return {
        "routeCode": route_code,
        "routeName": route["name"],
        "extraBuses": extra_buses,
        "demandChangePct": demand_change_pct,
        "current": {
            "buses": buses_now,
            "waitMinutes": wait_minutes(buses_now),
            "peakOccupancyPct": crowding,
            "passengersServed": served_now,
            "tripsPerDay": trips_now,
            "dailyOperatingCost": cost_now,
        },
        "scenario": {
            "buses": buses_after,
            "waitMinutes": wait_minutes(buses_after),
            "peakOccupancyPct": occupancy_after,
            "passengersServed": served_after,
            "tripsPerDay": trips_after,
            "dailyOperatingCost": cost_after,
        },
        "unservedDemandNow": max(0, demand - served_now),
        "unservedDemandScenario": max(0, demand_after - served_after),
        "costChange": cost_after - cost_now,
    }
