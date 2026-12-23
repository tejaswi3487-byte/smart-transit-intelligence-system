"""Dynamic disruption and what-if simulation for the transport network.

This service reuses the saved demand forecast and the PuLP fleet allocation
optimizer. A scenario is a temporary state: original SQLite data, historical
demand and fixed baseline allocations are never changed. Scenario inputs and
results are stored separately in the scenarios table.
"""

import json
import math
from datetime import datetime

from database import get_connection
from services.allocator import optimize_fleet_allocation

SCENARIO_TYPES = {"disruption", "what-if"}
DISRUPTION_TYPES = [
    "Road closure",
    "Heavy rain / waterlogging",
    "Bus breakdown",
    "Traffic jam",
    "Festival / event",
    "Accident",
]
SEVERITIES = {"Low", "Medium", "High"}
ROUTE_AVAILABILITY = {"Open", "Partially blocked", "Closed"}
WINDOWS = {"morning", "midday", "evening", "night"}

SEVERITY_MULTIPLIER = {"Low": 0.7, "Medium": 1.0, "High": 1.4}
AVAILABILITY_DELAY = {"Open": 1.0, "Partially blocked": 1.2, "Closed": 1.8}
AVAILABILITY_DEMAND = {"Open": 1.0, "Partially blocked": 1.1, "Closed": 1.0}

DISRUPTION_DELAY_BASE = {
    "Road closure": 0.85,
    "Heavy rain / waterlogging": 0.45,
    "Bus breakdown": 0.2,
    "Traffic jam": 0.55,
    "Festival / event": 0.25,
    "Accident": 0.95,
}

BREAKDOWN_BUSES = {"Low": 1, "Medium": 1, "High": 2}


def _coerce_int(value, name, minimum=None, maximum=None, default=None):
    if value is None or (isinstance(value, str) and not value.strip()):
        return default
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


def _bool(value):
    if isinstance(value, bool):
        return value
    if value is None:
        return False
    return str(value).strip().lower() in {"1", "true", "yes", "y", "on"}


def _load_routes():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT route_id, route_name, minimum_required_buses FROM routes ORDER BY route_id"
        ).fetchall()
    finally:
        conn.close()
    return [dict(row) for row in rows]


def _route_ids():
    return [row["route_id"] for row in _load_routes()]


def _stops_for_routes(route_ids):
    if not route_ids:
        return []
    placeholders = ",".join("?" for _ in route_ids)
    conn = get_connection()
    try:
        rows = conn.execute(
            f"""
            SELECT DISTINCT stop_id
            FROM route_stops
            WHERE route_id IN ({placeholders})
            ORDER BY stop_id
            """,
            route_ids,
        ).fetchall()
    finally:
        conn.close()
    return [row["stop_id"] for row in rows]


def _connections_for_stops(stop_ids):
    if not stop_ids:
        return []
    placeholders = ",".join("?" for _ in stop_ids)
    conn = get_connection()
    try:
        rows = conn.execute(
            f"""
            SELECT connection_id
            FROM route_connections
            WHERE from_stop_id IN ({placeholders})
              AND to_stop_id IN ({placeholders})
            ORDER BY connection_id
            """,
            stop_ids + stop_ids,
        ).fetchall()
    finally:
        conn.close()
    return [f"C-{row['connection_id']:03d}" for row in rows]


def _routes_for_connection(connection_id):
    """Routes that contain the two stops of a connection as consecutive stops."""
    clean = str(connection_id).strip().upper()
    if clean.startswith("C-"):
        clean = clean[2:]
    try:
        numeric = int(clean)
    except ValueError:
        return []
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT from_stop_id, to_stop_id FROM route_connections WHERE connection_id = ?",
            (numeric,),
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        return []
    from_stop, to_stop = row["from_stop_id"], row["to_stop_id"]
    conn = get_connection()
    try:
        route_rows = conn.execute(
            "SELECT route_id, stop_sequence, stop_id FROM route_stops ORDER BY route_id, stop_sequence"
        ).fetchall()
    finally:
        conn.close()
    routes = set()
    by_route = {}
    for item in route_rows:
        by_route.setdefault(item["route_id"], []).append(item["stop_id"])
    for route_id, stops in by_route.items():
        for left, right in zip(stops, stops[1:]):
            if {left, right} == {from_stop, to_stop}:
                routes.add(route_id)
    return sorted(routes)


def _scenario_name(payload, route_code):
    scenario_type = payload.get("scenarioType", "disruption")
    if scenario_type == "what-if":
        return (
            f"What-if: {route_code}, "
            f"{payload.get('extraBuses', 0)} extra buses, "
            f"demand {payload.get('demandChangePct', 0):+.0f}%"
        )
    return f"{payload.get('type', 'Disruption')} on {route_code}"


def _validate(payload):
    if not isinstance(payload, dict):
        raise ValueError("Request body must be a JSON object.")

    scenario_type = str(payload.get("scenarioType", "disruption")).strip().lower()
    if scenario_type not in SCENARIO_TYPES:
        raise ValueError("scenarioType must be 'disruption' or 'what-if'.")

    route_code = str(payload.get("routeCode", payload.get("route", "R-101"))).strip().upper()
    if route_code not in _route_ids():
        raise ValueError(f"Unknown route '{route_code}'.")

    disruption_type = str(payload.get("type", payload.get("disruptionType", "Road closure"))).strip()
    if disruption_type not in DISRUPTION_TYPES:
        raise ValueError(f"Unknown disruption type '{disruption_type}'.")

    severity = str(payload.get("severity", "Medium")).strip().title()
    if severity not in SEVERITIES:
        raise ValueError("Severity must be Low, Medium or High.")

    raw_availability = str(payload.get("routeAvailability", "Open")).strip()
    availability_map = {item.lower(): item for item in ROUTE_AVAILABILITY}
    route_availability = availability_map.get(raw_availability.lower(), raw_availability.title())
    if route_availability not in ROUTE_AVAILABILITY:
        raise ValueError("Route availability must be Open, Partially blocked or Closed.")

    duration_min = _coerce_int(
        payload.get("durationMin", payload.get("duration", 60)),
        "durationMin",
        minimum=1,
        maximum=480,
        default=60,
    )

    time_window = str(payload.get("timeWindow", payload.get("window", "all"))).strip().lower()
    if time_window not in WINDOWS and time_window != "all":
        raise ValueError("timeWindow must be morning, midday, evening, night or all.")

    demand_change_pct = _coerce_float(
        payload.get("demandChangePct", 0),
        "demandChangePct",
        default=0.0,
        minimum=-100.0,
        maximum=500.0,
    )
    peak_demand_change_pct = _coerce_float(
        payload.get("peakDemandChangePct", payload.get("peakDemandChange", 0)),
        "peakDemandChangePct",
        default=0.0,
        minimum=-100.0,
        maximum=500.0,
    )
    available_fleet = _coerce_int(
        payload.get("availableFleet", payload.get("fleetSize")),
        "availableFleet",
        minimum=0,
        maximum=200,
        default=None,
    )
    unavailable_buses = _coerce_int(
        payload.get("unavailableBuses", 0),
        "unavailableBuses",
        minimum=0,
        maximum=200,
        default=0,
    )
    extra_buses = _coerce_int(
        payload.get("extraBuses", 0),
        "extraBuses",
        minimum=0,
        maximum=50,
        default=0,
    )
    bus_capacity = _coerce_int(
        payload.get("busCapacity", payload.get("bus_capacity")),
        "busCapacity",
        minimum=1,
        maximum=500,
        default=None,
    )
    special_event = _bool(payload.get("specialEvent", payload.get("special_event", False)))

    connection_id = payload.get("connectionId", payload.get("connection"))
    if connection_id is not None and str(connection_id).strip() == "":
        connection_id = None

    unavailable_bus_ids = payload.get("unavailableBusIds", payload.get("unavailable_bus_ids"))
    if unavailable_bus_ids is not None and not isinstance(unavailable_bus_ids, list):
        raise ValueError("unavailableBusIds must be a list.")

    return {
        "scenarioType": scenario_type,
        "routeCode": route_code,
        "disruptionType": disruption_type,
        "severity": severity,
        "durationMin": duration_min,
        "timeWindow": time_window,
        "routeAvailability": route_availability,
        "demandChangePct": demand_change_pct,
        "peakDemandChangePct": peak_demand_change_pct,
        "availableFleet": available_fleet,
        "unavailableBuses": unavailable_buses,
        "extraBuses": extra_buses,
        "busCapacity": bus_capacity,
        "specialEvent": special_event,
        "connectionId": connection_id,
        "unavailableBusIds": unavailable_bus_ids,
        "location": str(payload.get("location", "")).strip(),
    }


def _delay_multiplier(validated):
    severity = validated["severity"]
    route_availability = validated["routeAvailability"]
    disruption_type = validated["disruptionType"]
    duration = validated["durationMin"]
    base = DISRUPTION_DELAY_BASE.get(disruption_type, 0.4)
    duration_factor = 0.5 + min(duration, 240) / 240.0
    multiplier = 1.0 + base * SEVERITY_MULTIPLIER[severity] * duration_factor * AVAILABILITY_DELAY[route_availability]
    return round(min(max(multiplier, 1.0), 10.0), 3)


def _scenario_inputs(validated):
    """Convert validated user input into optimizer inputs."""
    total_buses = 48
    ready_fleet = 42
    severity = validated["severity"]
    disruption_type = validated["disruptionType"]
    route_code = validated["routeCode"]
    route_availability = validated["routeAvailability"]

    # Base available fleet.
    if validated["availableFleet"] is not None:
        available_fleet = validated["availableFleet"]
    else:
        available_fleet = ready_fleet + validated["extraBuses"]

    # Bus breakdown reduces the available fleet.
    if disruption_type == "Bus breakdown":
        available_fleet = max(0, available_fleet - BREAKDOWN_BUSES[severity])

    unavailable_buses = validated["unavailableBuses"]
    if validated["unavailableBusIds"]:
        unavailable_buses = max(unavailable_buses, len(validated["unavailableBusIds"]))

    # Global demand changes.
    demand_change_pct = validated["demandChangePct"]
    peak_demand_change_pct = validated["peakDemandChangePct"]

    # Scenario-specific demand changes.
    route_demand_change = {}
    route_peak_change = {}
    closed_routes = set()
    multipliers = {}

    if disruption_type == "Festival / event":
        demand_change_pct = demand_change_pct + 15.0
        peak_demand_change_pct = peak_demand_change_pct + 25.0
    if validated["specialEvent"]:
        demand_change_pct = demand_change_pct + 10.0
        peak_demand_change_pct = peak_demand_change_pct + 20.0

    # Sudden peak-hour increase scenario: put the demand change into peak windows.
    if "increase" in str(validated.get("location", "")).lower():
        pass

    # Traffic delay and closures affect travel time.
    delay_multiplier = _delay_multiplier(validated)
    affected_routes = [route_code]

    if route_availability == "Closed" or disruption_type == "Road closure":
        closed_routes.add(route_code)
        delay_multiplier = max(delay_multiplier, 1.8)
    # A closure can also spill demand to routes that share stops with it.
    if closed_routes:
        # Shared-stop routes are identified later by the caller if needed.
        pass

    # Route-specific demand change applies to the selected route.
    if validated["demandChangePct"] != 0:
        route_demand_change[route_code] = validated["demandChangePct"]
    if validated["peakDemandChangePct"] != 0:
        route_peak_change[route_code] = validated["peakDemandChangePct"]

    # Traffic delay makes the selected route slower.
    multipliers[route_code] = delay_multiplier

    # Connection closure affects every route that uses that connection.
    if validated["connectionId"]:
        connection_routes = _routes_for_connection(validated["connectionId"])
        if connection_routes:
            affected_routes = sorted(set(affected_routes + connection_routes))
            for item in connection_routes:
                multipliers[item] = max(multipliers.get(item, 1.0), 1.5)
                closed_routes.add(item) if route_availability == "Closed" else None

    # Demand-only what-if scenarios use the selected route.
    if validated["scenarioType"] == "what-if":
        affected_routes = [route_code]
        # What-if extra buses increase available fleet.
        available_fleet = ready_fleet + validated["extraBuses"]
        # A what-if demand change can be positive or negative.
        if validated["demandChangePct"] != 0:
            route_demand_change[route_code] = validated["demandChangePct"]

    # Festival / special event increases demand on the affected route.
    if disruption_type == "Festival / event":
        route_demand_change[route_code] = route_demand_change.get(route_code, 0.0) + 15.0
        route_peak_change[route_code] = route_peak_change.get(route_code, 0.0) + 25.0

    # Clean None entries.
    closed_routes = {item for item in closed_routes if item}
    if not closed_routes:
        closed_routes = None
    else:
        closed_routes = sorted(closed_routes)

    return {
        "availableFleet": available_fleet,
        "unavailableBuses": unavailable_buses,
        "demandChangePct": demand_change_pct,
        "peakDemandChangePct": peak_demand_change_pct,
        "busCapacity": validated["busCapacity"],
        "specialEvent": validated["specialEvent"],
        "affectedRoutes": affected_routes,
        "routeDemandChange": route_demand_change,
        "routePeakDemandChange": route_peak_change,
        "routeTravelTimeMultipliers": multipliers,
        "closedRoutes": closed_routes if closed_routes is None else list(closed_routes),
        "delayMultiplier": delay_multiplier,
    }


def _affected_route_ids(validated, scenario_inputs):
    """Routes to highlight on the map."""
    route_code = validated["routeCode"]
    if validated["scenarioType"] == "what-if":
        return [route_code]
    # Disruption: affected route plus routes that share any stop with it.
    conn = get_connection()
    try:
        route_rows = conn.execute("SELECT route_id FROM routes ORDER BY route_id").fetchall()
    finally:
        conn.close()
    routes = [dict(row)["route_id"] for row in route_rows]
    # Reuse network map logic by reading route stops.
    conn = get_connection()
    try:
        rows = conn.execute("SELECT route_id, stop_id FROM route_stops").fetchall()
    finally:
        conn.close()
    stops_by_route = {}
    for row in rows:
        stops_by_route.setdefault(row["route_id"], set()).add(row["stop_id"])
    disrupted_stops = stops_by_route.get(route_code, set())
    affected = []
    for route in routes:
        if route == route_code or disrupted_stops.intersection(stops_by_route.get(route, set())):
            affected.append(route)
    if validated["connectionId"]:
        connection_routes = _routes_for_connection(validated["connectionId"])
        affected = sorted(set(affected + connection_routes))
    if scenario_inputs["closedRoutes"]:
        affected = sorted(set(affected + list(scenario_inputs["closedRoutes"])))
    return affected


def _metric_change(original, scenario, digits=1):
    if original is None or scenario is None:
        return {"original": original, "scenario": scenario, "change": None}
    change = round(float(scenario) - float(original), digits)
    if digits == 0:
        change = int(change)
    return {"original": original, "scenario": scenario, "change": change}


def _summary_values(result):
    optimized = result["optimized"]["summary"]
    inputs = result["inputs"]
    return {
        "availableFleet": inputs["availableFleet"],
        "passengerDemand": optimized["predictedDemand"],
        "busesAssignedTotal": optimized["busesAssignedTotal"],
        "peakBusesUsed": optimized["peakBusesUsed"],
        "remainingAvailableBuses": optimized["remainingAvailableBuses"],
        "averageWaitMinutes": optimized["averageWaitMinutes"],
        "capacityUtilizationPct": optimized["capacityUtilizationPct"],
        "unservedPassengers": optimized["unservedPassengers"],
        "passengersServed": optimized["passengersServed"],
        "fleetUtilizationPct": optimized["fleetUtilizationPct"],
    }


def _allocation_comparison(original_result, scenario_result):
    original_rows = {
        (row["route"], row["timeWindow"]): row["optimized"]["buses"]
        for row in original_result["rows"]
    }
    scenario_rows = {
        (row["route"], row["timeWindow"]): row["optimized"]["buses"]
        for row in scenario_result["rows"]
    }
    comparison = []
    for key in sorted(original_rows):
        original_buses = original_rows[key]
        scenario_buses = scenario_rows.get(key, original_buses)
        comparison.append(
            {
                "route": key[0],
                "timeWindow": key[1],
                "originalBuses": original_buses,
                "scenarioBuses": scenario_buses,
                "difference": scenario_buses - original_buses,
            }
        )
    return comparison


def _save_scenario(scenario_name, available_fleet, demand_change_pct, affected_route, result):
    created = datetime.now().isoformat(timespec="seconds")
    conn = get_connection()
    try:
        cursor = conn.execute(
            """
            INSERT INTO scenarios (
                scenario_name, available_fleet, demand_change_percentage,
                affected_route, scenario_results, created
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                scenario_name,
                int(available_fleet),
                float(demand_change_pct),
                affected_route,
                json.dumps(result),
                created,
            ),
        )
        conn.commit()
        return cursor.lastrowid
    finally:
        conn.close()


def run_scenario(payload):
    validated = _validate(payload)
    scenario_inputs = _scenario_inputs(validated)

    affected_routes = _affected_route_ids(validated, scenario_inputs)
    stop_ids = _stops_for_routes(affected_routes)
    connection_ids = _connections_for_stops(stop_ids)

    # Original conditions: no scenario changes.
    original_result = optimize_fleet_allocation(persist=False)

    # Scenario conditions.
    scenario_result = optimize_fleet_allocation(
        special_event=validated["specialEvent"],
        available_fleet=scenario_inputs["availableFleet"],
        unavailable_buses=scenario_inputs["unavailableBuses"],
        demand_change_pct=scenario_inputs["demandChangePct"],
        peak_demand_change_pct=scenario_inputs["peakDemandChangePct"],
        bus_capacity=scenario_inputs["busCapacity"],
        affected_routes=scenario_inputs["affectedRoutes"],
        route_travel_time_multipliers=scenario_inputs["routeTravelTimeMultipliers"],
        route_demand_change_pct=scenario_inputs["routeDemandChange"],
        route_peak_demand_change_pct=scenario_inputs["routePeakDemandChange"],
        closed_routes=scenario_inputs["closedRoutes"],
        persist=False,
    )

    original_values = _summary_values(original_result)
    scenario_values = _summary_values(scenario_result)

    comparison = {
        "fleetAvailability": _metric_change(
            original_values["availableFleet"], scenario_values["availableFleet"], 0
        ),
        "passengerDemand": _metric_change(
            original_values["passengerDemand"], scenario_values["passengerDemand"], 0
        ),
        "busesAssignedTotal": _metric_change(
            original_values["busesAssignedTotal"], scenario_values["busesAssignedTotal"], 0
        ),
        "peakBusesUsed": _metric_change(
            original_values["peakBusesUsed"], scenario_values["peakBusesUsed"], 0
        ),
        "remainingAvailableBuses": _metric_change(
            original_values["remainingAvailableBuses"],
            scenario_values["remainingAvailableBuses"],
            0,
        ),
        "averageWaitMinutes": _metric_change(
            original_values["averageWaitMinutes"],
            scenario_values["averageWaitMinutes"],
            1,
        ),
        "capacityUtilizationPct": _metric_change(
            original_values["capacityUtilizationPct"],
            scenario_values["capacityUtilizationPct"],
            1,
        ),
        "unservedPassengers": _metric_change(
            original_values["unservedPassengers"],
            scenario_values["unservedPassengers"],
            0,
        ),
        "passengersServed": _metric_change(
            original_values["passengersServed"], scenario_values["passengersServed"], 0
        ),
    }

    result = {
        "status": "ok",
        "simulated": True,
        "generatedAt": datetime.now().isoformat(timespec="seconds"),
        "scenarioType": validated["scenarioType"],
        "scenarioName": _scenario_name(validated, validated["routeCode"]),
        "inputs": validated,
        "scenarioInputs": scenario_inputs,
        "original": {
            "label": "Original conditions",
            "summary": original_values,
            "fixedBaselineSummary": original_result["baseline"]["summary"],
            "optimizer": original_result["optimizer"],
        },
        "scenario": {
            "label": "Simulated scenario",
            "summary": scenario_values,
            "fixedBaselineSummary": scenario_result["baseline"]["summary"],
            "optimizer": scenario_result["optimizer"],
            "rows": scenario_result["rows"],
            "explanations": scenario_result["explanations"],
            "assumptions": scenario_result["assumptions"],
            "constraints": scenario_result["constraints"],
        },
        "comparison": comparison,
        "allocationComparison": _allocation_comparison(original_result, scenario_result),
        "affected": {
            "routeIds": affected_routes,
            "stopIds": stop_ids,
            "connectionIds": connection_ids,
            "primaryRouteId": validated["routeCode"],
        },
        "mapImpact": {
            "highlightedRouteIds": affected_routes,
            "highlightedStopIds": stop_ids,
            "highlightedConnectionIds": connection_ids,
            "scenarioType": validated["scenarioType"],
            "disruptionType": validated["disruptionType"],
        },
        "changedRoutes": scenario_result["comparison"]["changedRouteIds"],
        "note": (
            "Simulated scenario only. Original SQLite data, demand history and "
            "fixed baseline allocations are unchanged. Results are planning "
            "estimates, not live transport control."
        ),
    }

    scenario_id = _save_scenario(
        scenario_name=result["scenarioName"],
        available_fleet=scenario_values["availableFleet"],
        demand_change_pct=validated["demandChangePct"],
        affected_route=validated["routeCode"],
        result=result,
    )
    result["scenarioId"] = scenario_id
    return result


def list_scenarios():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM scenarios ORDER BY created DESC, scenario_id DESC"
        ).fetchall()
    finally:
        conn.close()
    scenarios = []
    for row in rows:
        try:
            results = json.loads(row["scenario_results"]) if row["scenario_results"] else None
        except (TypeError, ValueError):
            results = row["scenario_results"]
        scenarios.append(
            {
                "id": row["scenario_id"],
                "name": row["scenario_name"],
                "availableFleet": row["available_fleet"],
                "demandChangePct": row["demand_change_percentage"],
                "affectedRoute": row["affected_route"],
                "created": row["created"],
                "hasResults": bool(results),
                "scenarioType": results.get("scenarioType") if isinstance(results, dict) else None,
                "affectedRoutes": results.get("affected", {}).get("routeIds", [])
                if isinstance(results, dict)
                else [],
            }
        )
    return scenarios


def get_scenario(scenario_id):
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM scenarios WHERE scenario_id = ?", (scenario_id,)
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        return None
    try:
        results = json.loads(row["scenario_results"]) if row["scenario_results"] else None
    except (TypeError, ValueError):
        results = row["scenario_results"]
    return {
        "id": row["scenario_id"],
        "name": row["scenario_name"],
        "availableFleet": row["available_fleet"],
        "demandChangePct": row["demand_change_percentage"],
        "affectedRoute": row["affected_route"],
        "created": row["created"],
        "results": results,
    }
