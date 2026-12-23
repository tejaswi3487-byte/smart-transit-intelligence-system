"""Intelligent bus fleet allocation optimizer (PuLP).

Decides how many buses to assign to each route in each time window, using
predicted passenger demand from the saved RandomForestRegressor, the SQLite
routes/buses/allocations tables and a PuLP integer linear program.

Input data
----------
- Predicted passenger demand per route and time window (demand_model.get_forecast).
- Available buses: rows in buses with availability_status = 'Available'.
- Unavailable buses: rows with availability_status != 'Available' (maintenance).
  These buses are never allocated.
- Bus passenger capacity: average capacity of available buses in SQLite
  (buses.capacity), or an explicit override for sensitivity tests.
- Current fixed allocation: allocations.current_buses per route and window.
  This is the baseline. The optimizer never changes baseline buses.
- Minimum required buses per route: routes.minimum_required_buses.
- Route travel time: routes.estimated_duration (one-way minutes).
- Round-trip time: 2 x one-way time + TURNAROUND_MINUTES.
- Time-window duration: from SERVICE_WINDOWS start/end times.
- Trips per bus: floor(window minutes / round-trip minutes) round trips,
  each giving two one-way passenger trips (out and back).

Optimization model
------------------
Variables
    x[r, w] integer >= 0 : buses assigned to route r in window w
    unserved[r, w] >= 0  : passengers not served on route r in window w
    shortfall[r, w] integer >= 0 : only used when the available fleet is
                         smaller than the sum of minimum required buses.

Objective
    Minimize total unserved passengers
    + 0.01 x total allocated bus-window assignments (small cost avoids using
      extra buses when demand is already covered)
    + 10000 x minimum-service shortfall (only when minimum service is not
      feasible with the available fleet).

Constraints
    1. For each window: sum_r x[r, w] <= available fleet.
       A bus is counted on only one route in a window; the same buses can be
       reused in another time window, so each window has its own limit.
    2. Unavailable (maintenance) buses are excluded from the available fleet.
    3. x[r, w] >= minimum_required_buses[r] when the available fleet covers the
       sum of minimums; otherwise shortfall variables allow a feasible plan and
       are heavily penalised.
    4. unserved[r, w] >= demand[r, w] - capacity[r, w] * x[r, w], where
       capacity[r, w] = one-way trips per bus x bus capacity (seats).
    5. Buses are integers (LpInteger) and non-negative.
    6. x[r, w] <= available fleet (redundant upper bound).

Performance formulas
--------------------
- capacity[r, w] = buses x one_way_trips_per_bus[r, w] x bus_capacity
- served = min(demand, capacity); unserved = max(0, demand - capacity)
- vehicle utilisation % = served / capacity x 100 (capacity that is used)
- headway minutes = round_trip_minutes / buses (for buses > 0)
- estimated wait minutes = headway / 2 = round_trip_minutes / (2 x buses)
  This assumes regular, evenly spaced service and passengers who arrive at
  random. Real waiting time also depends on passenger arrival patterns,
  traffic, bunching and service reliability.
- service frequency = buses x one-way trips per bus / window hours
  (one-way trips per hour)

The baseline is fixed: current_buses from allocations is read, evaluated and
never changed by the optimizer. Optimized recommendations are planning results
from synthetic data. They do not change real transport schedules.
"""

import math
from datetime import datetime

import pulp

from database import get_connection
from sample_data import SERVICE_WINDOWS
from services.demand_model import get_forecast

TURNAROUND_MINUTES = 8
BUS_USAGE_COST = 0.01
MIN_SERVICE_SHORTFALL_PENALTY = 10000.0
PEAK_WINDOWS = ("morning", "evening")
WINDOW_LABELS = {
    "morning": "Morning peak",
    "midday": "Afternoon (midday)",
    "evening": "Evening peak",
    "night": "Night",
}
SYNTHETIC_NOTE = (
    "Synthetic-data result. Demand comes from the saved RandomForestRegressor "
    "trained on simulated demand history. The optimizer returns planning "
    "recommendations only and does not change real transport schedules."
)


# ---------------------------------------------------------------------------
# Small parsing helpers
# ---------------------------------------------------------------------------

def _coerce_int(value, name, minimum=None, maximum=None):
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, bool):
        raise ValueError(f"{name} must be a whole number.")
    try:
        number = int(value)
    except (TypeError, ValueError):
        try:
            as_float = float(value)
        except (TypeError, ValueError):
            raise ValueError(f"{name} must be a whole number.")
        if not math.isfinite(as_float) or not as_float.is_integer():
            raise ValueError(f"{name} must be a whole number.")
        number = int(as_float)
    if minimum is not None and number < minimum:
        raise ValueError(f"{name} must be at least {minimum}.")
    if maximum is not None and number > maximum:
        raise ValueError(f"{name} must be at most {maximum}.")
    return number


def _coerce_float(value, name, default=0.0, minimum=None, maximum=None):
    if value is None or (isinstance(value, str) and not value.strip()):
        return default
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{name} must be a number.")
    if not math.isfinite(number):
        raise ValueError(f"{name} must be a finite number.")
    if minimum is not None and number < minimum:
        raise ValueError(f"{name} must be at least {minimum}.")
    if maximum is not None and number > maximum:
        raise ValueError(f"{name} must be at most {maximum}.")
    return number


def _clock_minutes(text):
    hours, minutes = [int(part) for part in str(text).split(":")]
    return hours * 60 + minutes


def _window_metadata():
    windows = []
    for window in SERVICE_WINDOWS:
        duration = _clock_minutes(window["end"]) - _clock_minutes(window["start"])
        windows.append(
            {
                "id": window["id"],
                "label": WINDOW_LABELS.get(window["id"], window["label"]),
                "start": window["start"],
                "end": window["end"],
                "share": window["share"],
                "durationMinutes": duration,
                "hours": duration / 60.0,
            }
        )
    return windows


# ---------------------------------------------------------------------------
# Input data from SQLite and the forecasting module
# ---------------------------------------------------------------------------

def _load_reference_data(connection=None):
    own_connection = connection is None
    conn = connection or get_connection()
    try:
        routes = [
            dict(row)
            for row in conn.execute(
                """
                SELECT route_id, route_name, total_distance, estimated_duration,
                       route_category, minimum_required_buses
                FROM routes
                ORDER BY route_id
                """
            ).fetchall()
        ]
        stats_row = conn.execute(
            """
            SELECT COUNT(*) AS total,
                   COALESCE(SUM(CASE WHEN availability_status = 'Available' THEN 1 ELSE 0 END), 0) AS available,
                   COALESCE(SUM(CASE WHEN availability_status != 'Available' THEN 1 ELSE 0 END), 0) AS unavailable,
                   COALESCE(SUM(CASE WHEN current_status = 'On Route' THEN 1 ELSE 0 END), 0) AS on_route,
                   COALESCE(SUM(CASE WHEN current_status = 'Available' THEN 1 ELSE 0 END), 0) AS spare,
                   COALESCE(SUM(CASE WHEN current_status = 'Maintenance' THEN 1 ELSE 0 END), 0) AS maintenance,
                   AVG(CASE WHEN availability_status = 'Available' THEN capacity END) AS avg_capacity,
                   MIN(CASE WHEN availability_status = 'Available' THEN capacity END) AS min_capacity,
                   MAX(CASE WHEN availability_status = 'Available' THEN capacity END) AS max_capacity
            FROM buses
            """
        ).fetchone()
        baseline_rows = conn.execute(
            "SELECT route_id, time_window, current_buses FROM allocations"
        ).fetchall()
    finally:
        if own_connection:
            conn.close()

    stats = dict(stats_row) if stats_row is not None else {}
    baseline_db = {
        (row["route_id"], row["time_window"]): int(row["current_buses"])
        for row in baseline_rows
    }
    return routes, stats, baseline_db


def _initial_fixed_allocation(routes, window_ids, available_fleet):
    """Documented fallback baseline when no current allocation is stored.

    Give every route its minimum_required_buses (at least 1) per window, in
    route order, until the available fleet for that window is used up.
    """
    allocation = {}
    for window_id in window_ids:
        remaining = max(0, int(available_fleet))
        for route in routes:
            wanted = max(1, int(route["minimum_required_buses"] or 1))
            given = min(wanted, remaining)
            allocation[(route["route_id"], window_id)] = given
            remaining -= given
    return allocation


def _build_route_window_model(
    routes,
    windows,
    bus_capacity,
    route_travel_time_multipliers=None,
    closed_routes=None,
):
    """Capacity, trip and timing parameters for each route x time window."""
    params = {}
    multipliers = route_travel_time_multipliers or {}
    closed = set(closed_routes or [])
    for route in routes:
        route_id = route["route_id"]
        base_trip_minutes = float(route["estimated_duration"])
        if route_id in closed:
            trip_minutes = base_trip_minutes
            round_trip_minutes = 2.0 * trip_minutes + TURNAROUND_MINUTES
            min_required = 0
        else:
            multiplier = float(multipliers.get(route_id, 1.0))
            if multiplier <= 0:
                multiplier = 1.0
            trip_minutes = base_trip_minutes * multiplier
            round_trip_minutes = 2.0 * trip_minutes + TURNAROUND_MINUTES
            min_required = max(1, int(route["minimum_required_buses"] or 1))
        for window in windows:
            window_minutes = float(window["durationMinutes"])
            if route_id in closed:
                full_round_trips = 0
                one_way_trips = 0
            else:
                full_round_trips = int(math.floor(window_minutes / round_trip_minutes))
                if full_round_trips >= 1:
                    one_way_trips = 2 * full_round_trips
                else:
                    full_round_trips = 0
                    one_way_trips = 1 if window_minutes >= trip_minutes else 0
            params[(route_id, window["id"])] = {
                "route": route,
                "window": window,
                "tripMinutes": trip_minutes,
                "roundTripMinutes": round_trip_minutes,
                "windowMinutes": window_minutes,
                "windowHours": window_minutes / 60.0,
                "roundTripsPerBus": full_round_trips,
                "oneWayTripsPerBus": one_way_trips,
                "capacityPerBus": one_way_trips * float(bus_capacity),
                "minRequiredBuses": min_required,
            }
    return params


def _load_demand(
    day_of_week,
    special_event,
    demand_change_pct,
    peak_demand_change_pct,
    affected_routes=None,
    route_demand_change=None,
    route_peak_demand_change=None,
):
    forecast = get_forecast(day_of_week=day_of_week, special_event=special_event)
    demand = {}
    affected_route_set = set(affected_routes or [])
    route_demand_map = route_demand_change if isinstance(route_demand_change, dict) else {}
    route_peak_map = route_peak_demand_change if isinstance(route_peak_demand_change, dict) else {}
    general_factor = max(0.0, 1.0 + demand_change_pct / 100.0)
    peak_extra = max(0.0, 1.0 + peak_demand_change_pct / 100.0)
    for item in forecast["predictions"]:
        base = float(item["passengers"])
        is_peak = item["timeWindow"] in PEAK_WINDOWS
        factor = general_factor * (peak_extra if is_peak else 1.0)
        if item["route"] in affected_route_set or item["route"] in route_demand_map:
            route_general = max(
                0.0, 1.0 + float(route_demand_map.get(item["route"], 0.0)) / 100.0
            )
            route_peak_extra = 1.0
            if is_peak:
                route_peak_extra = max(
                    0.0,
                    1.0
                    + float(route_peak_map.get(item["route"], 0.0)) / 100.0,
                )
            factor = factor * route_general * (route_peak_extra if is_peak else 1.0)
        demand[(item["route"], item["timeWindow"])] = max(0, int(round(base * factor)))
    return forecast, demand


# ---------------------------------------------------------------------------
# PuLP optimization model
# ---------------------------------------------------------------------------

def _solve_pulp(route_ids, window_ids, params, demand, available_fleet):
    problem = pulp.LpProblem("smart_transit_fleet_allocation", pulp.LpMinimize)
    fleet_limit = max(0, int(available_fleet))

    buses_var = {}
    unserved_var = {}
    for route_id in route_ids:
        safe_route = route_id.replace("-", "_").replace(" ", "_")
        for window_id in window_ids:
            buses_var[(route_id, window_id)] = pulp.LpVariable(
                f"buses_{safe_route}_{window_id}",
                lowBound=0,
                upBound=fleet_limit,
                cat=pulp.LpInteger,
            )
            unserved_var[(route_id, window_id)] = pulp.LpVariable(
                f"unserved_{safe_route}_{window_id}",
                lowBound=0,
                cat=pulp.LpContinuous,
            )

    first_window = window_ids[0]
    minimum_per_window = sum(
        params[(route_id, first_window)]["minRequiredBuses"]
        for route_id in route_ids
    )
    minimum_feasible = fleet_limit >= minimum_per_window

    shortfall_var = {}
    if minimum_feasible:
        for route_id in route_ids:
            safe_route = route_id.replace("-", "_").replace(" ", "_")
            for window_id in window_ids:
                problem += (
                    buses_var[(route_id, window_id)]
                    >= params[(route_id, window_id)]["minRequiredBuses"],
                    f"min_service_{safe_route}_{window_id}",
                )
    else:
        for route_id in route_ids:
            safe_route = route_id.replace("-", "_").replace(" ", "_")
            for window_id in window_ids:
                shortfall_var[(route_id, window_id)] = pulp.LpVariable(
                    f"shortfall_{safe_route}_{window_id}",
                    lowBound=0,
                    cat=pulp.LpInteger,
                )
                problem += (
                    buses_var[(route_id, window_id)]
                    + shortfall_var[(route_id, window_id)]
                    >= params[(route_id, window_id)]["minRequiredBuses"],
                    f"min_service_soft_{safe_route}_{window_id}",
                )

    for route_id in route_ids:
        safe_route = route_id.replace("-", "_").replace(" ", "_")
        for window_id in window_ids:
            capacity_per_bus = params[(route_id, window_id)]["capacityPerBus"]
            problem += (
                unserved_var[(route_id, window_id)]
                >= demand[(route_id, window_id)]
                - capacity_per_bus * buses_var[(route_id, window_id)],
                f"unserved_def_{safe_route}_{window_id}",
            )

    # One bus can work on only one route in the same time window.
    for window_id in window_ids:
        problem += (
            pulp.lpSum(
                buses_var[(route_id, window_id)] for route_id in route_ids
            )
            <= fleet_limit,
            f"fleet_limit_{window_id}",
        )

    total_unserved = pulp.lpSum(unserved_var.values())
    total_buses = pulp.lpSum(buses_var.values())
    objective = total_unserved + BUS_USAGE_COST * total_buses
    if not minimum_feasible:
        objective += MIN_SERVICE_SHORTFALL_PENALTY * pulp.lpSum(shortfall_var.values())
    problem += objective, "minimize_unserved_demand"

    solver = pulp.PULP_CBC_CMD(msg=False)
    problem.solve(solver)
    status = pulp.LpStatus.get(problem.status, str(problem.status))
    if status != "Optimal":
        raise RuntimeError(f"PuLP solver did not find an optimal solution (status: {status}).")

    buses = {
        key: max(0, int(round(pulp.value(variable) or 0)))
        for key, variable in buses_var.items()
    }
    shortfall = {
        key: max(0, int(round(pulp.value(variable) or 0)))
        for key, variable in shortfall_var.items()
    }
    shortfall_total = sum(shortfall.values())
    if shortfall_total == 0 and not minimum_feasible:
        # Derived shortfall for routes below their minimum requirement.
        shortfall_total = sum(
            max(
                0,
                params[(route_id, window_id)]["minRequiredBuses"]
                - buses[(route_id, window_id)],
            )
            for route_id in route_ids
            for window_id in window_ids
        )

    return buses, {
        "name": "PuLP CBC",
        "status": status,
        "objectiveValue": round(float(pulp.value(problem.objective) or 0.0), 2),
        "minimumServiceFeasible": minimum_feasible,
        "minimumRequiredPerWindow": int(minimum_per_window),
        "minimumShortfallTotal": int(shortfall_total),
        "fleetLimitPerWindow": int(fleet_limit),
    }


# ---------------------------------------------------------------------------
# Performance calculations
# ---------------------------------------------------------------------------

def _weighted_wait(rows):
    pairs = [
        (row["predictedDemand"], row["waitMinutes"])
        for row in rows
        if row["waitMinutes"] is not None and row["buses"] > 0
    ]
    total_weight = sum(weight for weight, _ in pairs)
    if total_weight <= 0:
        return None
    return round(
        sum(weight * wait for weight, wait in pairs) / total_weight, 1
    )


def _evaluate_plan(buses_map, params, demand, window_ids):
    rows = []
    for route_id in sorted({key[0] for key in params}):
        for window_id in window_ids:
            item = params[(route_id, window_id)]
            buses = int(buses_map.get((route_id, window_id), 0))
            predicted = int(demand[(route_id, window_id)])
            capacity = int(round(buses * item["capacityPerBus"]))
            served = min(predicted, capacity)
            unserved = max(0, predicted - capacity)
            if buses > 0:
                headway = item["roundTripMinutes"] / buses
                wait = item["roundTripMinutes"] / (2.0 * buses)
                frequency = (
                    buses * item["oneWayTripsPerBus"] / item["windowHours"]
                )
                headway_value = round(headway, 1)
                wait_value = round(wait, 1)
            else:
                headway_value = None
                wait_value = None
                frequency = 0.0
            utilization = round(100.0 * served / capacity, 1) if capacity > 0 else 0.0
            rows.append(
                {
                    "route": route_id,
                    "routeName": item["route"]["route_name"],
                    "routeCategory": item["route"]["route_category"],
                    "timeWindow": window_id,
                    "timeWindowLabel": item["window"]["label"],
                    "windowStart": item["window"]["start"],
                    "windowEnd": item["window"]["end"],
                    "predictedDemand": predicted,
                    "buses": buses,
                    "capacity": capacity,
                    "servedPassengers": served,
                    "unservedPassengers": unserved,
                    "waitMinutes": wait_value,
                    "headwayMinutes": headway_value,
                    "frequencyPerHour": round(frequency, 2),
                    "roundTripsPerBus": item["roundTripsPerBus"],
                    "oneWayTripsPerBus": item["oneWayTripsPerBus"],
                    "capacityPerBus": int(round(item["capacityPerBus"])),
                    "roundTripMinutes": round(item["roundTripMinutes"], 1),
                    "tripMinutes": item["tripMinutes"],
                    "windowMinutes": item["windowMinutes"],
                    "minRequiredBuses": item["minRequiredBuses"],
                    "meetsMinimumService": buses >= item["minRequiredBuses"],
                    "vehicleUtilizationPct": utilization,
                }
            )
    return rows


def _summarize(rows, windows, available_fleet):
    by_window = []
    for window in windows:
        window_rows = [row for row in rows if row["timeWindow"] == window["id"]]
        buses = sum(row["buses"] for row in window_rows)
        capacity = sum(row["capacity"] for row in window_rows)
        demand = sum(row["predictedDemand"] for row in window_rows)
        served = sum(row["servedPassengers"] for row in window_rows)
        unserved = demand - served
        by_window.append(
            {
                "timeWindow": window["id"],
                "label": window["label"],
                "start": window["start"],
                "end": window["end"],
                "durationMinutes": window["durationMinutes"],
                "busesAllocated": buses,
                "remainingAvailableBuses": max(0, available_fleet - buses),
                "fleetUtilizationPct": (
                    round(100.0 * buses / available_fleet, 1)
                    if available_fleet > 0
                    else 0.0
                ),
                "predictedDemand": demand,
                "capacity": capacity,
                "servedPassengers": served,
                "unservedPassengers": unserved,
                "servedPct": round(100.0 * served / demand, 1) if demand > 0 else 0.0,
                "capacityUtilizationPct": (
                    round(100.0 * served / capacity, 1) if capacity > 0 else 0.0
                ),
                "averageWaitMinutes": _weighted_wait(window_rows),
                "frequencyPerHour": round(
                    sum(row["frequencyPerHour"] for row in window_rows), 2
                ),
                "tripsPerHour": round(
                    sum(row["frequencyPerHour"] for row in window_rows), 2
                ),
            }
        )

    total_demand = sum(row["predictedDemand"] for row in rows)
    total_capacity = sum(row["capacity"] for row in rows)
    total_served = sum(row["servedPassengers"] for row in rows)
    total_unserved = total_demand - total_served
    bus_assignments = sum(row["buses"] for row in rows)
    peak_buses = max((item["busesAllocated"] for item in by_window), default=0)

    return {
        "availableFleet": available_fleet,
        "busesAssignedTotal": bus_assignments,
        "averageBusesPerWindow": (
            round(bus_assignments / len(windows), 1) if windows else 0.0
        ),
        "peakBusesUsed": peak_buses,
        "remainingAvailableBuses": max(0, available_fleet - peak_buses),
        "fleetUtilizationPct": (
            round(100.0 * peak_buses / available_fleet, 1)
            if available_fleet > 0
            else 0.0
        ),
        "predictedDemand": total_demand,
        "capacity": total_capacity,
        "passengersServed": total_served,
        "unservedPassengers": total_unserved,
        "servedPct": (
            round(100.0 * total_served / total_demand, 1)
            if total_demand > 0
            else 0.0
        ),
        "capacityUtilizationPct": (
            round(100.0 * total_served / total_capacity, 1)
            if total_capacity > 0
            else 0.0
        ),
        "averageWaitMinutes": _weighted_wait(rows),
        "byWindow": by_window,
    }


def _metric_change(baseline, optimized, digits=1):
    if baseline is None or optimized is None:
        return {"baseline": baseline, "optimized": optimized, "change": None}
    change = round(float(optimized) - float(baseline), digits)
    if digits == 0:
        change = int(change)
    return {"baseline": baseline, "optimized": optimized, "change": change}


# ---------------------------------------------------------------------------
# Human-readable explanations
# ---------------------------------------------------------------------------

def _build_reason(base_row, opt_row):
    demand = base_row["predictedDemand"]
    min_required = base_row["minRequiredBuses"]
    diff = opt_row["buses"] - base_row["buses"]

    if diff > 0:
        if base_row["buses"] < min_required and base_row["unservedPassengers"] == 0:
            text = (
                f"Minimum service requirement is {min_required} buses; allocation "
                f"rises from {base_row['buses']} to {opt_row['buses']}."
            )
            if opt_row["unservedPassengers"] == 0:
                text += (
                    f" Predicted demand ({demand}) is covered by "
                    f"{opt_row['capacity']} seats."
                )
            else:
                text += (
                    f" {opt_row['unservedPassengers']} passengers still cannot be "
                    "served with the available fleet."
                )
            return text
        text = (
            f"Predicted demand ({demand}) is higher than the baseline capacity "
            f"({base_row['capacity']}). Added {diff} bus(es): capacity rises to "
            f"{opt_row['capacity']} and unserved passengers fall from "
            f"{base_row['unservedPassengers']} to {opt_row['unservedPassengers']}."
        )
        if opt_row["unservedPassengers"] > 0:
            text += " Demand is still not fully covered with the available fleet."
        else:
            text += " Demand is fully covered."
        if base_row["buses"] < min_required:
            text += f" Baseline was below the minimum of {min_required} buses."
        return text

    if diff < 0:
        released = abs(diff)
        if (
            opt_row["unservedPassengers"] == 0
            and base_row["unservedPassengers"] == 0
        ):
            text = (
                f"Predicted demand ({demand}) is covered by {opt_row['buses']} "
                f"buses (capacity {opt_row['capacity']}). Released {released} "
                "bus(es) for busier windows."
            )
        else:
            text = (
                f"Moved {released} bus(es) to route-windows where each bus serves "
                f"more passengers; unserved passengers here change from "
                f"{base_row['unservedPassengers']} to "
                f"{opt_row['unservedPassengers']}."
            )
        if not opt_row["meetsMinimumService"]:
            text += (
                f" Below minimum service ({min_required}) because the available "
                "fleet is too small."
            )
        return text

    if base_row["buses"] < min_required:
        return (
            f"Kept at {opt_row['buses']} bus(es); minimum requirement is "
            f"{min_required} but the available fleet is too small."
        )
    if opt_row["unservedPassengers"] == 0:
        return (
            f"No change: {opt_row['buses']} bus(es) cover predicted demand "
            f"({demand}) with capacity {opt_row['capacity']}."
        )
    return (
        f"No change: {opt_row['buses']} bus(es) assigned and "
        f"{opt_row['unservedPassengers']} passengers remain unserved. "
        "Adding more buses here would not use the available fleet better than "
        "busier route-windows."
    )


def _route_explanations(routes, combined_rows):
    explanations = []
    for route in routes:
        route_rows = [
            row for row in combined_rows if row["route"] == route["route_id"]
        ]
        changed = [
            row for row in route_rows if row["difference"]["buses"] != 0
        ]
        if changed:
            parts = []
            for row in changed:
                diff = row["difference"]["buses"]
                sign = "+" if diff > 0 else ""
                if diff > 0:
                    if (
                        row["baseline"]["unservedPassengers"] == 0
                        and row["optimized"]["unservedPassengers"] == 0
                        and row["baseline"]["buses"]
                        < row["baseline"]["minRequiredBuses"]
                    ):
                        compact = (
                            f"raised from {row['baseline']['buses']} to "
                            f"{row['optimized']['buses']} to meet the minimum "
                            f"service requirement of "
                            f"{row['baseline']['minRequiredBuses']} buses; "
                            f"demand {row['predictedDemand']} is covered"
                        )
                    else:
                        compact = (
                            f"demand {row['predictedDemand']} exceeded baseline "
                            f"capacity {row['baseline']['capacity']}; added buses "
                            f"cut unserved demand from "
                            f"{row['baseline']['unservedPassengers']} to "
                            f"{row['optimized']['unservedPassengers']}"
                        )
                        if row["optimized"]["unservedPassengers"] > 0:
                            compact += " (some demand still unserved)"
                else:
                    if (
                        row["baseline"]["unservedPassengers"] == 0
                        and row["optimized"]["unservedPassengers"] == 0
                    ):
                        compact = (
                            f"demand {row['predictedDemand']} is covered by "
                            f"{row['optimized']['buses']} buses; released "
                            f"{abs(diff)} bus(es) for busier windows"
                        )
                    else:
                        compact = (
                            f"moved {abs(diff)} bus(es) to route-windows where "
                            f"each bus serves more passengers; unserved demand "
                            f"changes from "
                            f"{row['baseline']['unservedPassengers']} to "
                            f"{row['optimized']['unservedPassengers']}"
                        )
                parts.append(
                    f"{row['timeWindowLabel']}: {sign}{diff} bus(es) — {compact}."
                )
            text = " ".join(parts)
        else:
            peak = max(route_rows, key=lambda row: row["predictedDemand"])
            if peak["optimized"]["unservedPassengers"] == 0:
                text = (
                    f"No change in any window. {peak['timeWindowLabel']}: "
                    f"{peak['optimized']['buses']} bus(es) give capacity "
                    f"{peak['optimized']['capacity']} for "
                    f"{peak['predictedDemand']} predicted passengers, so demand "
                    "is covered."
                )
            else:
                text = (
                    f"No change in any window. {peak['timeWindowLabel']}: "
                    f"{peak['optimized']['buses']} bus(es) give capacity "
                    f"{peak['optimized']['capacity']} for "
                    f"{peak['predictedDemand']} predicted passengers; "
                    f"{peak['optimized']['unservedPassengers']} remain unserved "
                    "and the available fleet is already fully used in the "
                    "busiest windows."
                )
        explanations.append(
            {
                "route": route["route_id"],
                "routeName": route["route_name"],
                "text": text,
            }
        )
    return explanations


# ---------------------------------------------------------------------------
# Persist recommended results (baseline columns stay untouched)
# ---------------------------------------------------------------------------

def persist_optimized_results(combined_rows):
    """Write optimized recommendations to allocations, keeping baseline intact.

    Only the recommended/capacity/performance columns are updated.
    current_buses and baseline_buses are never changed.
    """
    conn = get_connection()
    try:
        for row in combined_rows:
            optimized = row["optimized"]
            wait = optimized["waitMinutes"] if optimized["waitMinutes"] is not None else 0.0
            conn.execute(
                """
                UPDATE allocations
                SET recommended_buses = ?,
                    predicted_demand = ?,
                    estimated_capacity = ?,
                    unserved_passengers = ?,
                    estimated_waiting_time = ?,
                    vehicle_utilization = ?
                WHERE route_id = ? AND time_window = ?
                """,
                (
                    optimized["buses"],
                    row["predictedDemand"],
                    optimized["capacity"],
                    optimized["unservedPassengers"],
                    wait,
                    optimized["vehicleUtilizationPct"],
                    row["route"],
                    row["timeWindow"],
                ),
            )
        conn.commit()
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------

def optimize_fleet_allocation(
    day_of_week=None,
    special_event=False,
    available_fleet=None,
    unavailable_buses=None,
    demand_change_pct=0.0,
    peak_demand_change_pct=0.0,
    bus_capacity=None,
    affected_route=None,
    affected_routes=None,
    route_travel_time_multipliers=None,
    route_demand_change_pct=0.0,
    route_peak_demand_change_pct=None,
    closed_routes=None,
    persist=False,
):
    """Run the baseline evaluation and the PuLP optimizer; return full results."""
    routes, stats, baseline_db = _load_reference_data()
    if not routes:
        raise RuntimeError("No routes found. Run the database seed first.")

    total_buses = int(stats.get("total") or 0)
    ready_from_db = int(stats.get("available") or 0)

    unavailable_value = _coerce_int(
        unavailable_buses, "unavailableBuses", minimum=0, maximum=total_buses
    )
    available_value = _coerce_int(
        available_fleet, "availableFleet", minimum=0, maximum=200
    )

    # Effective fleet: never more than currently available buses, and never
    # including unavailable (maintenance) buses.
    effective_fleet = ready_from_db
    if unavailable_value is not None and available_value is None:
        effective_fleet = min(effective_fleet, max(0, total_buses - unavailable_value))
    if available_value is not None:
        effective_fleet = available_value

    demand_change = _coerce_float(
        demand_change_pct, "demandChangePct", default=0.0, minimum=-100.0, maximum=500.0
    )
    peak_change = _coerce_float(
        peak_demand_change_pct,
        "peakDemandChangePct",
        default=0.0,
        minimum=-100.0,
        maximum=500.0,
    )

    override_capacity = _coerce_int(
        bus_capacity, "busCapacity", minimum=1, maximum=500
    )
    if override_capacity is not None:
        seats = override_capacity
        capacity_source = "Input override (busCapacity)"
    else:
        avg_capacity = stats.get("avg_capacity")
        seats = int(round(float(avg_capacity))) if avg_capacity else 40
        capacity_source = (
            "Average capacity of available buses in SQLite (buses.capacity)"
        )

    windows = _window_metadata()
    window_ids = [window["id"] for window in windows]
    route_ids = [route["route_id"] for route in routes]

    # Normalise affected-route inputs.
    if affected_route and not affected_routes:
        affected_routes = [affected_route]
    affected_route_list = list(affected_routes or [])
    if isinstance(route_travel_time_multipliers, dict):
        multipliers = dict(route_travel_time_multipliers)
    else:
        multipliers = {}
    if isinstance(route_demand_change_pct, dict):
        route_demand_map = dict(route_demand_change_pct)
    else:
        route_demand_map = {
            route_id: route_demand_change_pct for route_id in affected_route_list
        }
    if isinstance(route_peak_demand_change_pct, dict):
        route_peak_map = dict(route_peak_demand_change_pct)
    elif route_peak_demand_change_pct is None:
        route_peak_map = {}
    else:
        route_peak_map = {
            route_id: route_peak_demand_change_pct for route_id in affected_route_list
        }
    closed_route_set = set(closed_routes or [])
    if affected_route and closed_route_set is None:
        closed_route_set = set()

    forecast, demand = _load_demand(
        day_of_week=day_of_week,
        special_event=special_event,
        demand_change_pct=demand_change,
        peak_demand_change_pct=peak_change,
        affected_routes=affected_route_list,
        route_demand_change=route_demand_map,
        route_peak_demand_change=route_peak_map,
    )

    # Baseline: current fixed allocation stored in the database.
    baseline_buses = {}
    missing_baseline = False
    for route_id in route_ids:
        for window_id in window_ids:
            key = (route_id, window_id)
            if key in baseline_db:
                baseline_buses[key] = max(0, int(baseline_db[key]))
            else:
                missing_baseline = True
    if missing_baseline:
        fallback = _initial_fixed_allocation(routes, window_ids, effective_fleet)
        for key, value in fallback.items():
            baseline_buses.setdefault(key, value)
        baseline_source = (
            "allocations.current_buses where present; documented initial fixed "
            "allocation (minimum_required_buses per route, capped by the "
            "available fleet) where missing"
        )
    else:
        baseline_source = (
            "allocations.current_buses in SQLite (current fixed allocation "
            "stored in the database)"
        )

    params = _build_route_window_model(
        routes,
        windows,
        seats,
        route_travel_time_multipliers=multipliers,
        closed_routes=closed_route_set,
    )
    optimized_buses, solver_info = _solve_pulp(
        route_ids, window_ids, params, demand, effective_fleet
    )

    baseline_rows = _evaluate_plan(baseline_buses, params, demand, window_ids)
    optimized_rows = _evaluate_plan(optimized_buses, params, demand, window_ids)
    baseline_map = {
        (row["route"], row["timeWindow"]): row for row in baseline_rows
    }
    optimized_map = {
        (row["route"], row["timeWindow"]): row for row in optimized_rows
    }

    window_order = {window_id: index for index, window_id in enumerate(window_ids)}
    combined_rows = []
    for route_id in route_ids:
        for window_id in sorted(window_ids, key=lambda item: window_order[item]):
            base_row = baseline_map[(route_id, window_id)]
            opt_row = optimized_map[(route_id, window_id)]
            diff_buses = opt_row["buses"] - base_row["buses"]
            diff_wait = (
                round(opt_row["waitMinutes"] - base_row["waitMinutes"], 1)
                if opt_row["waitMinutes"] is not None
                and base_row["waitMinutes"] is not None
                else None
            )
            combined_rows.append(
                {
                    "key": f"{route_id}|{window_id}",
                    "route": route_id,
                    "routeName": base_row["routeName"],
                    "routeCategory": base_row["routeCategory"],
                    "timeWindow": window_id,
                    "timeWindowLabel": base_row["timeWindowLabel"],
                    "windowStart": base_row["windowStart"],
                    "windowEnd": base_row["windowEnd"],
                    "predictedDemand": base_row["predictedDemand"],
                    "modelPredictedDemand": base_row["predictedDemand"],
                    "roundTripMinutes": base_row["roundTripMinutes"],
                    "tripMinutes": base_row["tripMinutes"],
                    "windowMinutes": base_row["windowMinutes"],
                    "roundTripsPerBus": base_row["roundTripsPerBus"],
                    "oneWayTripsPerBus": base_row["oneWayTripsPerBus"],
                    "capacityPerBus": base_row["capacityPerBus"],
                    "minRequiredBuses": base_row["minRequiredBuses"],
                    "baseline": base_row,
                    "optimized": opt_row,
                    "difference": {
                        "buses": diff_buses,
                        "capacity": opt_row["capacity"] - base_row["capacity"],
                        "servedPassengers": (
                            opt_row["servedPassengers"]
                            - base_row["servedPassengers"]
                        ),
                        "unservedPassengers": (
                            opt_row["unservedPassengers"]
                            - base_row["unservedPassengers"]
                        ),
                        "waitMinutes": diff_wait,
                        "frequencyPerHour": round(
                            opt_row["frequencyPerHour"]
                            - base_row["frequencyPerHour"],
                            2,
                        ),
                        "vehicleUtilizationPct": round(
                            opt_row["vehicleUtilizationPct"]
                            - base_row["vehicleUtilizationPct"],
                            1,
                        ),
                    },
                    "reason": _build_reason(base_row, opt_row),
                }
            )

    baseline_summary = _summarize(baseline_rows, windows, effective_fleet)
    optimized_summary = _summarize(optimized_rows, windows, effective_fleet)

    baseline_window_map = {
        item["timeWindow"]: item for item in baseline_summary["byWindow"]
    }
    optimized_window_map = {
        item["timeWindow"]: item for item in optimized_summary["byWindow"]
    }
    comparison_by_window = []
    for window in windows:
        base_window = baseline_window_map[window["id"]]
        opt_window = optimized_window_map[window["id"]]
        comparison_by_window.append(
            {
                "timeWindow": window["id"],
                "label": window["label"],
                "start": window["start"],
                "end": window["end"],
                "buses": _metric_change(
                    base_window["busesAllocated"],
                    opt_window["busesAllocated"],
                    0,
                ),
                "remainingAvailableBuses": _metric_change(
                    base_window["remainingAvailableBuses"],
                    opt_window["remainingAvailableBuses"],
                    0,
                ),
                "fleetUtilizationPct": _metric_change(
                    base_window["fleetUtilizationPct"],
                    opt_window["fleetUtilizationPct"],
                    1,
                ),
                "capacity": _metric_change(
                    base_window["capacity"], opt_window["capacity"], 0
                ),
                "servedPassengers": _metric_change(
                    base_window["servedPassengers"], opt_window["servedPassengers"], 0
                ),
                "unservedPassengers": _metric_change(
                    base_window["unservedPassengers"],
                    opt_window["unservedPassengers"],
                    0,
                ),
                "capacityUtilizationPct": _metric_change(
                    base_window["capacityUtilizationPct"],
                    opt_window["capacityUtilizationPct"],
                    1,
                ),
                "averageWaitMinutes": _metric_change(
                    base_window["averageWaitMinutes"],
                    opt_window["averageWaitMinutes"],
                    1,
                ),
                "frequencyPerHour": _metric_change(
                    base_window["frequencyPerHour"],
                    opt_window["frequencyPerHour"],
                    2,
                ),
            }
        )

    comparison_metrics = {
        "busesAssignedTotal": _metric_change(
            baseline_summary["busesAssignedTotal"],
            optimized_summary["busesAssignedTotal"],
            0,
        ),
        "peakBusesUsed": _metric_change(
            baseline_summary["peakBusesUsed"],
            optimized_summary["peakBusesUsed"],
            0,
        ),
        "remainingAvailableBuses": _metric_change(
            baseline_summary["remainingAvailableBuses"],
            optimized_summary["remainingAvailableBuses"],
            0,
        ),
        "fleetUtilizationPct": _metric_change(
            baseline_summary["fleetUtilizationPct"],
            optimized_summary["fleetUtilizationPct"],
            1,
        ),
        "capacity": _metric_change(
            baseline_summary["capacity"], optimized_summary["capacity"], 0
        ),
        "passengersServed": _metric_change(
            baseline_summary["passengersServed"],
            optimized_summary["passengersServed"],
            0,
        ),
        "unservedPassengers": _metric_change(
            baseline_summary["unservedPassengers"],
            optimized_summary["unservedPassengers"],
            0,
        ),
        "servedPct": _metric_change(
            baseline_summary["servedPct"], optimized_summary["servedPct"], 1
        ),
        "capacityUtilizationPct": _metric_change(
            baseline_summary["capacityUtilizationPct"],
            optimized_summary["capacityUtilizationPct"],
            1,
        ),
        "averageWaitMinutes": _metric_change(
            baseline_summary["averageWaitMinutes"],
            optimized_summary["averageWaitMinutes"],
            1,
        ),
    }

    changed_cells = [
        row for row in combined_rows if row["difference"]["buses"] != 0
    ]
    changed_routes = sorted({row["route"] for row in changed_cells})
    route_explanations = _route_explanations(routes, combined_rows)

    if persist:
        persist_optimized_results(combined_rows)

    assumptions = [
        "Predicted demand per route and time window comes from the saved RandomForestRegressor (synthetic demand history).",
        "Available fleet = buses with availability_status 'Available' in SQLite; unavailable/maintenance buses are never allocated.",
        f"Bus passenger capacity = {seats} seats per one-way trip ({capacity_source}).",
        f"One-way trip time = routes.estimated_duration. Round-trip time = 2 x one-way time + {TURNAROUND_MINUTES} min turnaround/layover.",
        "Round trips per bus in a window = floor(window minutes / round-trip minutes). Each round trip gives two one-way passenger trips (out and back).",
        "Capacity of a route-window = buses x one-way trips per bus x bus capacity. One bus is never assumed to serve unlimited passengers.",
        "A bus works on only one route in a time window. The same buses can be reused in other time windows, so each window has its own fleet limit.",
        "Service is assumed regular and passengers arrive at random. Estimated wait = half the headway, where headway = round-trip minutes / buses on that route. Actual waiting time also depends on passenger arrival patterns, traffic, bunching and service reliability.",
        "Service frequency = buses x one-way trips per bus / window hours (one-way passenger trips per hour).",
        "Vehicle (capacity) utilisation = passengers served / available capacity x 100. Fleet utilisation = buses used in the busiest window / available fleet x 100.",
        "Baseline = current fixed allocation stored in allocations.current_buses. The optimizer never changes baseline buses.",
        f"A small cost of {BUS_USAGE_COST} per bus-window avoids assigning extra buses when demand is already covered.",
        "Results are planning recommendations from synthetic data and do not change real transport schedules.",
    ]
    constraints = [
        "Fleet limit per time window: total buses allocated across routes <= available fleet. This also stops one bus being counted on several routes in the same window.",
        "Unavailable/maintenance buses are excluded from the available fleet and never allocated.",
        "Decision variables are non-negative integers (LpInteger).",
        "Every route gets at least its minimum_required_buses in every window when the available fleet can cover the sum of minimums; otherwise a heavily penalised shortfall variable is used and reported.",
        "Unserved passengers >= predicted demand - (buses x capacity per bus), so bus capacity limits are enforced.",
        "Capacity per bus follows complete round trips that fit in the time window using route round-trip time.",
        "Objective = total unserved passengers + 0.01 x total bus-window assignments (+ 10000 x minimum-service shortfall when minimum service is infeasible).",
    ]

    available_capacity_stats = {
        "minSeats": stats.get("min_capacity"),
        "maxSeats": stats.get("max_capacity"),
        "averageSeats": (
            round(float(stats["avg_capacity"]), 1)
            if stats.get("avg_capacity") is not None
            else None
        ),
    }

    return {
        "status": "ok",
        "generatedAt": datetime.now().isoformat(timespec="seconds"),
        "syntheticData": True,
        "optimizer": solver_info,
        "inputs": {
            "totalBuses": total_buses,
            "availableFleet": effective_fleet,
            "unavailableBuses": max(0, total_buses - effective_fleet),
            "onRouteBuses": int(stats.get("on_route") or 0),
            "spareBuses": int(stats.get("spare") or 0),
            "maintenanceBuses": int(stats.get("maintenance") or 0),
            "busCapacity": seats,
            "busCapacitySource": capacity_source,
            "availableBusCapacity": available_capacity_stats,
            "minimumRequiredBusesPerWindow": solver_info["minimumRequiredPerWindow"],
            "baselineSource": baseline_source,
            "demandSource": "RandomForestRegressor saved model",
            "demandChangePct": demand_change,
            "peakDemandChangePct": peak_change,
            "peakWindows": list(PEAK_WINDOWS),
            "timeWindows": windows,
            "routes": [
                {
                    "route": route["route_id"],
                    "routeName": route["route_name"],
                    "routeCategory": route["route_category"],
                    "tripMinutes": route["estimated_duration"],
                    "minimumRequiredBuses": route["minimum_required_buses"],
                }
                for route in routes
            ],
        },
        "modelForecast": {
            "modelName": forecast["modelName"],
            "forecastDate": forecast["forecastDate"],
            "dayOfWeek": forecast["dayOfWeek"],
            "dayType": forecast.get("dayType"),
            "specialEvent": forecast["specialEvent"],
            "predictedTotal": forecast["predictedTotal"],
            "syntheticData": True,
            "note": forecast["note"],
        },
        "baseline": {
            "label": "Current fixed allocation (baseline)",
            "source": baseline_source,
            "summary": baseline_summary,
        },
        "optimized": {
            "label": "PuLP optimized allocation (recommended)",
            "solver": solver_info["name"],
            "summary": optimized_summary,
        },
        "comparison": {
            "metrics": comparison_metrics,
            "byWindow": comparison_by_window,
            "changedRouteWindows": len(changed_cells),
            "routesChanged": len(changed_routes),
            "changedRouteIds": changed_routes,
            "baselineLabel": "Current fixed allocation (baseline)",
            "optimizedLabel": "PuLP optimized allocation (recommended)",
        },
        "rows": combined_rows,
        "explanations": route_explanations,
        "assumptions": assumptions,
        "constraints": constraints,
        "note": SYNTHETIC_NOTE,
    }
