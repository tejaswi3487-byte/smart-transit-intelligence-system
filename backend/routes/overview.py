"""Overview dashboard endpoint: fleet counts, demand, allocation and alerts."""

from flask import Blueprint, jsonify

from database import get_connection
from routes.complaints import complaint_to_dict, fetch_complaints
from services.allocator import optimize_fleet_allocation
from services.demand_model import get_forecast

overview_bp = Blueprint("overview", __name__)


@overview_bp.get("/api/overview")
def get_overview():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT current_status, COUNT(*) AS count FROM buses GROUP BY current_status"
        ).fetchall()
        fleet = {"On Route": 0, "Available": 0, "Maintenance": 0}
        for row in rows:
            fleet[row["current_status"]] = row["count"]

        active_routes = conn.execute("SELECT COUNT(*) FROM routes").fetchone()[0]
        stops_count = conn.execute("SELECT COUNT(*) FROM bus_stops").fetchone()[0]
        open_complaints = conn.execute(
            "SELECT COUNT(*) FROM complaints WHERE status = 'Open'"
        ).fetchone()[0]
        recent_complaints = fetch_complaints(conn, limit=5)
        active_disruptions = conn.execute(
            "SELECT COUNT(*) FROM disruptions WHERE status = 'Active'"
        ).fetchone()[0]

        complaint_counts = {}
        for row in conn.execute(
            "SELECT complaint_category, COUNT(*) AS count FROM complaints GROUP BY complaint_category"
        ).fetchall():
            complaint_counts[row["complaint_category"]] = row["count"]
    finally:
        conn.close()

    forecast = get_forecast()
    route_totals = forecast.get("routeTotals", [])
    predicted_demand_today = sum(item.get("predicted", 0) for item in route_totals)
    top_routes = sorted(route_totals, key=lambda item: item.get("predicted", 0), reverse=True)[:6]

    allocation_result = optimize_fleet_allocation(persist=False)
    baseline = allocation_result["baseline"]["summary"]
    optimized = allocation_result["optimized"]["summary"]
    comparison = allocation_result["comparison"]["metrics"]

    return jsonify(
        {
            "fleet": {
                "totalBuses": sum(fleet.values()),
                "onRoute": fleet["On Route"],
                "available": fleet["Available"],
                "maintenance": fleet["Maintenance"],
            },
            "activeRoutes": active_routes,
            "stopsCount": stops_count,
            "predictedDemandToday": predicted_demand_today,
            "overcrowdingAlerts": 0,
            "openComplaints": open_complaints,
            "activeDisruptions": active_disruptions,
            "complaintCounts": complaint_counts,
            "hourlyDemand": [],
            "fleetStatus": [
                {"name": "On Route", "value": fleet["On Route"]},
                {"name": "Available", "value": fleet["Available"]},
                {"name": "Maintenance", "value": fleet["Maintenance"]},
            ],
            "topRoutes": top_routes,
            "recentComplaints": [
                complaint_to_dict(row) for row in recent_complaints
            ],
            "allocation": {
                "baseline": baseline,
                "optimized": optimized,
                "comparison": comparison,
            },
            "isPlaceholder": False,
            "isSimulated": True,
            "note": "Fleet, routes, stops, complaints and disruptions come from SQLite. Demand and allocation come from the saved forecasting model and PuLP optimizer. All data is simulated.",
        }
    )
