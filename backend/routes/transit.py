"""Routes, bus stops and network (graph) endpoints (Part 1 schema)."""

from flask import Blueprint, jsonify, request

from database import get_connection
from services.network import build_network
from services.network_map import build_network_map

transit_bp = Blueprint("transit", __name__)

HISTORY_DAYS = 21


def _fetch_routes(conn):
    """Routes mapped to the API shape used by the frontend."""
    route_rows = conn.execute("SELECT * FROM routes ORDER BY route_id").fetchall()
    stop_rows = conn.execute(
        """
        SELECT route_id, stop_id FROM route_stops
        ORDER BY route_id, stop_sequence
        """
    ).fetchall()
    stops_by_route = {}
    for row in stop_rows:
        stops_by_route.setdefault(row["route_id"], []).append(row["stop_id"])

    bus_rows = conn.execute(
        """
        SELECT assigned_route, COUNT(*) AS count FROM buses
        WHERE assigned_route IS NOT NULL
        GROUP BY assigned_route
        """
    ).fetchall()
    buses_by_route = {row["assigned_route"]: row["count"] for row in bus_rows}

    return [
        {
            "id": row["route_id"],
            "code": row["route_id"],
            "name": row["route_name"],
            "from": row["start_location"],
            "to": row["end_location"],
            "distanceKm": row["total_distance"],
            "tripMinutes": row["estimated_duration"],
            "busesAssigned": buses_by_route.get(row["route_id"], 0),
            "minimumRequiredBuses": row["minimum_required_buses"],
            "routeCategory": row["route_category"],
            "status": "Active",
            "stopIds": stops_by_route.get(row["route_id"], []),
        }
        for row in route_rows
    ]


def _fetch_stops(conn):
    """Bus stops with routes serving them and average daily boardings."""
    stop_rows = conn.execute("SELECT * FROM bus_stops ORDER BY stop_id").fetchall()
    route_rows = conn.execute(
        "SELECT route_id, stop_id FROM route_stops ORDER BY route_id, stop_sequence"
    ).fetchall()
    routes_by_stop = {}
    for row in route_rows:
        routes_by_stop.setdefault(row["stop_id"], []).append(row["route_id"])

    boarding_rows = conn.execute(
        """
        SELECT stop_id, SUM(boarding_count) AS boardings FROM demand_history
        GROUP BY stop_id
        """
    ).fetchall()
    boardings_by_stop = {row["stop_id"]: row["boardings"] for row in boarding_rows}

    return [
        {
            "id": row["stop_id"],
            "name": row["stop_name"],
            "lat": row["latitude"],
            "lng": row["longitude"],
            "isAccessible": bool(row["is_accessible"]),
            "hasShelter": bool(row["is_accessible"]),
            "dailyBoardings": round(
                boardings_by_stop.get(row["stop_id"], 0) / HISTORY_DAYS
            ),
            "routes": routes_by_stop.get(row["stop_id"], []),
        }
        for row in stop_rows
    ]


@transit_bp.get("/api/routes")
def list_routes():
    conn = get_connection()
    try:
        routes = _fetch_routes(conn)
    finally:
        conn.close()
    return jsonify({"routes": routes, "count": len(routes)})


@transit_bp.get("/api/stops")
def list_stops():
    conn = get_connection()
    try:
        stops = _fetch_stops(conn)
    finally:
        conn.close()
    return jsonify({"stops": stops, "count": len(stops)})


@transit_bp.get("/api/network")
def get_network():
    """Stop graph: nodes = stops, connections = stop-to-stop edges with travel time."""
    conn = get_connection()
    try:
        routes = _fetch_routes(conn)
        stops = _fetch_stops(conn)
    finally:
        conn.close()
    return jsonify(build_network(routes, stops))


@transit_bp.get("/api/network/map")
def get_network_map():
    """Simulated transport network map data for the Leaflet page.

    Query parameter: window (morning, midday, evening, night; default morning).
    Returns SQLite route paths, stops, connections, simulated demand, latest
    stored allocations, disruptions and deterministic simulated bus positions.
    """
    window_id = (request.args.get("window") or "morning").strip().lower()
    try:
        result = build_network_map(window_id)
    except ValueError as error:
        return jsonify({"status": "error", "error": str(error)}), 400
    return jsonify(result)
