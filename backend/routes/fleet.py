"""Bus fleet endpoint (Part 1 schema)."""

from flask import Blueprint, jsonify

from database import get_connection

fleet_bp = Blueprint("fleet", __name__)


@fleet_bp.get("/api/buses")
def list_buses():
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM buses ORDER BY bus_id").fetchall()
    finally:
        conn.close()

    buses = [
        {
            "id": row["bus_id"],
            "regNo": row["bus_number"],
            "capacity": row["capacity"],
            "status": row["current_status"],
            "routeCode": row["assigned_route"],
            "availabilityStatus": row["availability_status"],
        }
        for row in rows
    ]

    summary = {
        "totalBuses": len(buses),
        "onRoute": sum(1 for bus in buses if bus["status"] == "On Route"),
        "available": sum(1 for bus in buses if bus["status"] == "Available"),
        "maintenance": sum(1 for bus in buses if bus["status"] == "Maintenance"),
        "readyFleet": sum(
            1 for bus in buses if bus["availabilityStatus"] == "Available"
        ),
    }
    return jsonify({"buses": buses, "summary": summary})
