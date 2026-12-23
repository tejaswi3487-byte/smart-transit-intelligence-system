"""Simulated transport network map data service.

Builds the data for the interactive Leaflet / OpenStreetMap page from SQLite:
- routes and ordered stop paths (route_stops + bus_stops coordinates),
- stop-to-stop connections (route_connections),
- simulated stop demand and boarding/alighting history (demand_history),
- current and recommended bus allocations (allocations),
- disruption records and affected routes (disruptions),
- deterministic simulated bus positions along each assigned route path.

All coordinates come from SQLite bus_stops. Bus positions are a demonstration
only: they are interpolated along ordered stop paths in the browser. This is not
GPS tracking and not live traffic information.
"""

from datetime import datetime

from database import get_connection
from sample_data import DISRUPTION_TYPES, SERVICE_WINDOWS

WINDOW_LABELS = {
    "morning": "Morning peak",
    "midday": "Afternoon (midday)",
    "evening": "Evening peak",
    "night": "Night",
}
TURNAROUND_MINUTES = 8
HIGH_DEMAND_DAILY_BOARDINGS = 1200

ROUTE_COLORS = {
    "R-101": "#2563eb",
    "R-102": "#7c3aed",
    "R-103": "#0891b2",
    "R-104": "#db2777",
    "R-105": "#4f46e5",
    "R-106": "#0d9488",
    "R-107": "#9333ea",
    "R-108": "#0369a1",
    "R-109": "#c026d3",
    "R-110": "#1d4ed8",
    "R-111": "#0e7490",
    "R-112": "#a21caf",
}
FALLBACK_COLORS = [
    "#1e40af",
    "#6d28d9",
    "#0e7490",
    "#be185d",
    "#4338ca",
    "#0f766e",
    "#7e22ce",
    "#075985",
    "#a21caf",
    "#1d4ed8",
    "#155e75",
    "#86198f",
]

SIMULATION_NOTE = (
    "Simulated demonstration map. Route paths and stop markers use SQLite "
    "coordinates. Simulated bus positions move along their assigned route stop "
    "paths for this demo only. This is not GPS tracking and not live traffic "
    "information."
)


def _windows():
    windows = []
    for window in SERVICE_WINDOWS:
        start_h, start_m = [int(part) for part in window["start"].split(":")]
        end_h, end_m = [int(part) for part in window["end"].split(":")]
        duration = (end_h * 60 + end_m) - (start_h * 60 + start_m)
        windows.append(
            {
                "id": window["id"],
                "label": WINDOW_LABELS.get(window["id"], window["label"]),
                "start": window["start"],
                "end": window["end"],
                "durationMinutes": duration,
                "share": window.get("share"),
            }
        )
    return windows


def _get_route_color(route_id, index):
    if route_id in ROUTE_COLORS:
        return ROUTE_COLORS[route_id]
    return FALLBACK_COLORS[index % len(FALLBACK_COLORS)]


def _affected_route_ids(route_id, routes):
    """Disrupted route plus other routes that share any stop with it."""
    route_by_id = {route["id"]: route for route in routes}
    disrupted_stops = set(route_by_id.get(route_id, {}).get("stopIds", []))
    affected = []
    for route in routes:
        if route["id"] == route_id or disrupted_stops.intersection(route["stopIds"]):
            affected.append(route["id"])
    return affected


def _assign_buses(available_buses, counts, route_order):
    """Assign real fleet rows to routes for one window and plan.

    Existing on-route buses stay on their database route while that route still
    has room in the target allocation. Deficit routes then take available spare
    buses first, then released buses, in deterministic bus_id order. No bus is
    placed on more than one route in the same window.
    """
    assigned = {route_id: [] for route_id in route_order}
    used = set()

    # Keep existing on-route buses where the target allocation still needs them.
    for bus in available_buses:
        route_id = bus["assigned_route"]
        if (
            route_id in assigned
            and bus["current_status"] == "On Route"
            and len(assigned[route_id]) < max(0, int(counts.get(route_id, 0)))
        ):
            assigned[route_id].append(bus)
            used.add(bus["bus_id"])

    pool = [bus for bus in available_buses if bus["bus_id"] not in used]
    pool.sort(key=lambda bus: (0 if not bus["assigned_route"] else 1, bus["bus_id"]))
    for route_id in route_order:
        needed = max(0, int(counts.get(route_id, 0)) - len(assigned[route_id]))
        for _ in range(needed):
            if not pool:
                break
            assigned[route_id].append(pool.pop(0))

    return assigned, pool


def build_network_map(window_id="morning"):
    """Return all map data for the selected time window.

    Raises ValueError for an unknown time window.
    """
    windows = _windows()
    window_ids = [window["id"] for window in windows]
    if window_id not in window_ids:
        raise ValueError(
            f"Unknown window '{window_id}'. Use one of: {', '.join(window_ids)}."
        )

    conn = get_connection()
    try:
        route_rows = conn.execute("SELECT * FROM routes ORDER BY route_id").fetchall()
        stop_rows = conn.execute("SELECT * FROM bus_stops ORDER BY stop_id").fetchall()
        route_stop_rows = conn.execute(
            """
            SELECT route_id, stop_id, stop_sequence
            FROM route_stops
            ORDER BY route_id, stop_sequence
            """
        ).fetchall()
        connection_rows = conn.execute(
            """
            SELECT rc.connection_id, rc.from_stop_id, rc.to_stop_id,
                   rc.distance, rc.estimated_travel_time, rc.connection_type,
                   s1.stop_name AS from_name, s2.stop_name AS to_name
            FROM route_connections rc
            JOIN bus_stops s1 ON s1.stop_id = rc.from_stop_id
            JOIN bus_stops s2 ON s2.stop_id = rc.to_stop_id
            ORDER BY rc.connection_id
            """
        ).fetchall()
        bus_rows = conn.execute("SELECT * FROM buses ORDER BY bus_id").fetchall()
        demand_rows = conn.execute(
            """
            SELECT stop_id,
                   SUM(boarding_count) AS boardings,
                   SUM(alighting_count) AS alightings,
                   COUNT(DISTINCT travel_date) AS days
            FROM demand_history
            GROUP BY stop_id
            """
        ).fetchall()
        allocation_rows = conn.execute(
            """
            SELECT a.*, r.route_name, r.minimum_required_buses,
                   r.estimated_duration, r.route_category
            FROM allocations a
            JOIN routes r ON r.route_id = a.route_id
            ORDER BY a.route_id, a.time_window
            """
        ).fetchall()
        disruption_rows = conn.execute(
            "SELECT * FROM disruptions ORDER BY disruption_id"
        ).fetchall()
    finally:
        conn.close()

    stops_by_id = {
        row["stop_id"]: {
            "id": row["stop_id"],
            "name": row["stop_name"],
            "lat": float(row["latitude"]),
            "lng": float(row["longitude"]),
            "isAccessible": bool(row["is_accessible"]),
        }
        for row in stop_rows
    }

    stop_ids_by_route = {}
    for row in route_stop_rows:
        stop_ids_by_route.setdefault(row["route_id"], []).append(row["stop_id"])

    demand_by_stop = {}
    for row in demand_rows:
        days = max(1, int(row["days"] or 1))
        boardings = int(row["boardings"] or 0)
        alightings = int(row["alightings"] or 0)
        avg_boardings = round(boardings / days)
        avg_alightings = round(alightings / days)
        demand_by_stop[row["stop_id"]] = {
            "estimatedDailyBoardings": avg_boardings,
            "estimatedDailyAlightings": avg_alightings,
            "totalBoardings": boardings,
            "totalAlightings": alightings,
            "sampleDays": days,
            "demandLevel": (
                "high"
                if avg_boardings >= HIGH_DEMAND_DAILY_BOARDINGS
                else "normal"
            ),
        }

    # Pair of consecutive stops -> routes that use that connection.
    pair_routes = {}
    for route_row in route_rows:
        stop_ids = stop_ids_by_route.get(route_row["route_id"], [])
        for from_id, to_id in zip(stop_ids, stop_ids[1:]):
            pair_routes.setdefault(tuple(sorted((from_id, to_id))), set()).add(
                route_row["route_id"]
            )

    # Connections from SQLite route_connections with geometry from bus_stops.
    connections = []
    connections_by_stop = {}
    for row in connection_rows:
        from_stop = stops_by_id.get(row["from_stop_id"])
        to_stop = stops_by_id.get(row["to_stop_id"])
        if not from_stop or not to_stop:
            continue
        key = tuple(sorted((row["from_stop_id"], row["to_stop_id"])))
        route_ids = sorted(pair_routes.get(key, set()))
        connection = {
            "id": f"C-{row['connection_id']:03d}",
            "fromStopId": row["from_stop_id"],
            "toStopId": row["to_stop_id"],
            "fromName": row["from_name"],
            "toName": row["to_name"],
            "from": {"lat": from_stop["lat"], "lng": from_stop["lng"]},
            "to": {"lat": to_stop["lat"], "lng": to_stop["lng"]},
            "distanceKm": float(row["distance"]),
            "travelMinutes": float(row["estimated_travel_time"]),
            "connectionType": row["connection_type"],
            "routeIds": route_ids,
        }
        connections.append(connection)
        connections_by_stop.setdefault(row["from_stop_id"], []).append(
            {
                "stopId": to_stop["id"],
                "stopName": to_stop["name"],
                "distanceKm": float(row["distance"]),
                "travelMinutes": float(row["estimated_travel_time"]),
                "connectionType": row["connection_type"],
                "routeIds": route_ids,
            }
        )
        connections_by_stop.setdefault(row["to_stop_id"], []).append(
            {
                "stopId": from_stop["id"],
                "stopName": from_stop["name"],
                "distanceKm": float(row["distance"]),
                "travelMinutes": float(row["estimated_travel_time"]),
                "connectionType": row["connection_type"],
                "routeIds": route_ids,
            }
        )

    # Route geometry follows ordered route_stops.
    routes = []
    for index, row in enumerate(route_rows):
        route_id = row["route_id"]
        stop_ids = stop_ids_by_route.get(route_id, [])
        ordered_stops = [
            stops_by_id[stop_id] for stop_id in stop_ids if stop_id in stops_by_id
        ]
        path = [[stop["lat"], stop["lng"]] for stop in ordered_stops]
        trip_minutes = float(row["estimated_duration"])
        routes.append(
            {
                "id": route_id,
                "code": route_id,
                "name": row["route_name"],
                "routeName": row["route_name"],
                "from": row["start_location"],
                "to": row["end_location"],
                "distanceKm": float(row["total_distance"]),
                "tripMinutes": trip_minutes,
                "roundTripMinutes": round(2.0 * trip_minutes + TURNAROUND_MINUTES, 1),
                "routeCategory": row["route_category"],
                "minimumRequiredBuses": int(row["minimum_required_buses"]),
                "color": _get_route_color(route_id, index),
                "stopIds": stop_ids,
                "stopCount": len(ordered_stops),
                "path": path,
            }
        )
    route_by_id = {route["id"]: route for route in routes}

    # Stops with route list, connections and simulated demand.
    routes_by_stop = {}
    for route in routes:
        for stop_id in route["stopIds"]:
            routes_by_stop.setdefault(stop_id, []).append(route["id"])

    stops = []
    for stop_id, base in stops_by_id.items():
        demand = demand_by_stop.get(stop_id, {})
        route_ids = routes_by_stop.get(stop_id, [])
        stops.append(
            {
                **base,
                "routeIds": route_ids,
                "routeCodes": route_ids,
                "routeColors": [
                    route_by_id[route_id]["color"]
                    for route_id in route_ids
                    if route_id in route_by_id
                ],
                "connections": sorted(
                    connections_by_stop.get(stop_id, []),
                    key=lambda item: (item["travelMinutes"], item["stopName"]),
                ),
                "estimatedDailyBoardings": demand.get("estimatedDailyBoardings", 0),
                "estimatedDailyAlightings": demand.get("estimatedDailyAlightings", 0),
                "totalBoardings": demand.get("totalBoardings", 0),
                "totalAlightings": demand.get("totalAlightings", 0),
                "sampleDays": demand.get("sampleDays", 0),
                "demandLevel": demand.get("demandLevel", "normal"),
            }
        )

    # Disruption records and affected routes.
    disruption_impact = {
        route["id"]: _affected_route_ids(route["id"], routes) for route in routes
    }
    disruptions = []
    for row in disruption_rows:
        route_id = row["route_id"]
        disruptions.append(
            {
                "id": f"D-{row['disruption_id']:03d}",
                "databaseId": row["disruption_id"],
                "routeId": route_id,
                "routeCode": route_id,
                "routeName": route_by_id.get(route_id, {}).get("name", route_id),
                "type": row["disruption_type"],
                "severity": row["severity"],
                "durationMin": int(row["duration"]),
                "status": row["status"],
                "active": row["status"] == "Active",
                "affectedRouteIds": disruption_impact.get(route_id, [route_id]),
            }
        )

    # Allocation rows for every route and window (latest stored values).
    allocation_by_key = {}
    for row in allocation_rows:
        allocation_by_key[(row["route_id"], row["time_window"])] = row

    route_window = []
    allocation_rows_by_route = {}
    for route in routes:
        for window in windows:
            row = allocation_by_key.get((route["id"], window["id"]))
            if row is None:
                baseline_buses = 0
                optimized_buses = 0
                row_values = {
                    "predicted_demand": 0,
                    "estimated_capacity": 0,
                    "unserved_passengers": 0,
                    "estimated_waiting_time": None,
                    "vehicle_utilization": 0.0,
                }
            else:
                baseline_buses = int(row["current_buses"])
                optimized_buses = int(row["recommended_buses"])
                row_values = {
                    "predicted_demand": int(row["predicted_demand"]),
                    "estimated_capacity": int(row["estimated_capacity"]),
                    "unserved_passengers": int(row["unserved_passengers"]),
                    "estimated_waiting_time": (
                        float(row["estimated_waiting_time"])
                        if row["estimated_waiting_time"] is not None
                        else None
                    ),
                    "vehicle_utilization": float(row["vehicle_utilization"]),
                }
            difference = optimized_buses - baseline_buses
            item = {
                "key": f"{route['id']}|{window['id']}",
                "routeId": route["id"],
                "routeCode": route["id"],
                "routeName": route["name"],
                "routeColor": route["color"],
                "timeWindow": window["id"],
                "timeWindowLabel": window["label"],
                "windowStart": window["start"],
                "windowEnd": window["end"],
                "baselineBuses": baseline_buses,
                "optimizedBuses": optimized_buses,
                "difference": difference,
                "minRequiredBuses": route["minimumRequiredBuses"],
                "meetsMinimumService": optimized_buses
                >= route["minimumRequiredBuses"],
                "predictedDemand": row_values["predicted_demand"],
                "capacity": row_values["estimated_capacity"],
                "servedPassengers": max(
                    0,
                    row_values["predicted_demand"]
                    - row_values["unserved_passengers"],
                ),
                "unservedPassengers": row_values["unserved_passengers"],
                "waitMinutes": row_values["estimated_waiting_time"],
                "utilizationPct": row_values["vehicle_utilization"],
            }
            route_window.append(item)
            allocation_rows_by_route.setdefault(route["id"], {})[window["id"]] = item

    for route in routes:
        route["dailyPredictedDemand"] = sum(
            item["predictedDemand"]
            for item in allocation_rows_by_route.get(route["id"], {}).values()
        )
        route["windows"] = allocation_rows_by_route.get(route["id"], {})

    # Simulated buses: deterministic assignment and movement parameters.
    bus_list = [dict(row) for row in bus_rows]
    available_buses = [
        bus for bus in bus_list if bus["availability_status"] == "Available"
    ]
    maintenance_buses = [
        bus for bus in bus_list if bus["availability_status"] != "Available"
    ]
    route_order = [route["id"] for route in routes]
    route_index = {route_id: index for index, route_id in enumerate(route_order)}

    simulated_buses = {}
    simulated_bus_counts = {}
    for window in windows:
        wid = window["id"]
        baseline_counts = {
            route["id"]: allocation_rows_by_route[route["id"]][wid]["baselineBuses"]
            for route in routes
        }
        optimized_counts = {
            route["id"]: allocation_rows_by_route[route["id"]][wid]["optimizedBuses"]
            for route in routes
        }
        simulated_buses[wid] = {}
        simulated_bus_counts[wid] = {}
        for plan, counts in (
            ("baseline", baseline_counts),
            ("optimized", optimized_counts),
        ):
            assigned, leftovers = _assign_buses(available_buses, counts, route_order)
            plan_buses = []
            counts_by_route = {}
            for route_id in route_order:
                route = route_by_id[route_id]
                buses_on_route = assigned[route_id]
                counts_by_route[route_id] = len(buses_on_route)
                r_index = route_index[route_id]
                for bus_index, bus in enumerate(buses_on_route):
                    db_route = bus["assigned_route"]
                    if plan == "baseline":
                        status = (
                            "Baseline allocation"
                            if db_route == route_id
                            else "Baseline allocation (from spare pool)"
                        )
                        changed = False
                    elif db_route == route_id:
                        status = "Recommended: same route as baseline"
                        changed = False
                    elif db_route is None:
                        status = "Recommended: newly assigned from spare pool"
                        changed = True
                    else:
                        status = f"Recommended: reassigned from {db_route}"
                        changed = True

                    phase = round(
                        (
                            (bus_index + 0.5) / max(1, len(buses_on_route))
                            + (r_index % 6) * 0.035
                        )
                        % 1.0,
                        3,
                    )
                    plan_buses.append(
                        {
                            "busId": bus["bus_id"],
                            "busNumber": bus["bus_number"],
                            "capacity": int(bus["capacity"]),
                            "status": bus["current_status"],
                            "availabilityStatus": bus["availability_status"],
                            "assignedRouteId": route_id,
                            "assignedRouteCode": route_id,
                            "assignedRouteName": route["name"],
                            "routeColor": route["color"],
                            "baselineRouteId": db_route,
                            "baselineRouteCode": db_route,
                            "isChangedAllocation": changed,
                            "allocationStatus": status,
                            "plan": plan,
                            "window": wid,
                            "phase": phase,
                            "direction": 1 if bus_index % 2 == 0 else -1,
                            "speedPerSecond": round(
                                0.008 + (r_index % 5) * 0.0012, 4
                            ),
                        }
                    )
            plan_buses.sort(
                key=lambda item: (
                    route_index[item["assignedRouteId"]],
                    item["phase"],
                    item["busId"],
                )
            )
            simulated_buses[wid][plan] = plan_buses
            simulated_bus_counts[wid][plan] = counts_by_route
            simulated_buses[wid][f"{plan}Unassigned"] = [
                {
                    "busId": bus["bus_id"],
                    "busNumber": bus["bus_number"],
                    "capacity": int(bus["capacity"]),
                    "status": bus["current_status"],
                }
                for bus in leftovers
            ]

    # City bounds from the real stop coordinates.
    lats = [stop["lat"] for stop in stops]
    lngs = [stop["lng"] for stop in stops]
    bounds = (
        [[min(lats), min(lngs)], [max(lats), max(lngs)]]
        if lats and lngs
        else [[18.45, 73.7], [18.65, 73.95]]
    )
    center = (
        [round((min(lats) + max(lats)) / 2, 5), round((min(lngs) + max(lngs)) / 2, 5)]
        if lats and lngs
        else [18.52, 73.85]
    )

    high_demand_stops = sum(1 for stop in stops if stop["demandLevel"] == "high")
    fleet = {
        "totalBuses": len(bus_list),
        "available": len(available_buses),
        "maintenance": len(maintenance_buses),
        "onRouteCurrent": sum(
            1 for bus in bus_list if bus["current_status"] == "On Route"
        ),
        "spareAvailable": sum(
            1 for bus in bus_list if bus["current_status"] == "Available"
        ),
    }

    active_disruption_route_ids = sorted(
        {item["routeId"] for item in disruptions if item["active"]}
    )

    return {
        "status": "ok",
        "syntheticData": True,
        "mapType": "simulated-demonstration",
        "generatedAt": datetime.now().isoformat(timespec="seconds"),
        "selectedWindow": window_id,
        "windows": windows,
        "center": center,
        "bounds": bounds,
        "routes": routes,
        "stops": stops,
        "connections": connections,
        "disruptions": disruptions,
        "disruptionTypes": DISRUPTION_TYPES,
        "activeDisruptionRouteIds": active_disruption_route_ids,
        "disruptionImpact": disruption_impact,
        "fleet": fleet,
        "highDemandThreshold": HIGH_DEMAND_DAILY_BOARDINGS,
        "highDemandStops": high_demand_stops,
        "normalDemandStops": len(stops) - high_demand_stops,
        "allocations": {
            "source": {
                "baseline": "allocations.current_buses (fixed current allocation)",
                "optimized": "allocations.recommended_buses (latest stored PuLP optimizer result)",
            },
            "routeWindow": route_window,
        },
        "simulatedBuses": simulated_buses,
        "simulatedBusCounts": simulated_bus_counts,
        "note": SIMULATION_NOTE,
        "dataNote": (
            "All values are simulated. Stop coordinates and connections come from "
            "SQLite. Stop demand is the average daily boarding/alighting history "
            "in demand_history. Allocations come from the allocations table."
        ),
        "disruptionNote": (
            "Disruption activation on this page is a local demonstration. It is "
            "not saved to the database and does not change real services."
        ),
    }
