"""Disruption simulator, what-if analysis and scenario history endpoints.

Estimates are still placeholder rules. Each simulator / what-if run is saved in
the scenarios table with the inputs and the result.
"""

import json
from datetime import datetime

from flask import Blueprint, jsonify, request

from database import get_connection
from sample_data import DISRUPTION_TYPES
from services.simulation import get_scenario, list_scenarios as list_saved_scenarios, run_scenario

disruptions_bp = Blueprint("disruptions", __name__)


def _scenario_to_dict(row):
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
        "results": results,
        "created": row["created"],
    }


def _save_scenario(
    scenario_name,
    available_fleet,
    demand_change_pct,
    affected_route,
    result,
):
    """Store one scenario run and return the new scenario_id."""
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


@disruptions_bp.get("/api/disruptions")
def list_disruptions():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM disruptions ORDER BY disruption_id"
        ).fetchall()
    finally:
        conn.close()

    recent = [
        {
            "id": f"D-{row['disruption_id']:03d}",
            "type": row["disruption_type"],
            "route": row["route_id"],
            "severity": row["severity"],
            "durationMin": row["duration"],
            "status": row["status"],
        }
        for row in rows
    ]
    return jsonify(
        {
            "types": DISRUPTION_TYPES,
            "recent": recent,
            "isPlaceholder": True,
        }
    )


@disruptions_bp.get("/api/scenarios")
def list_scenarios():
    """Saved simulator and what-if runs from the scenarios table."""
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM scenarios ORDER BY created DESC, scenario_id DESC"
        ).fetchall()
    finally:
        conn.close()
    scenarios = list_saved_scenarios()
    return jsonify({"scenarios": scenarios, "count": len(scenarios)})


@disruptions_bp.post("/api/disruptions/simulate")
def simulate_disruption():
    """Run a real disruption scenario and save it separately.

    Body fields (all optional): scenarioType, type, routeCode, severity,
    durationMin, location, routeAvailability, fleetSize, availableFleet,
    unavailableBuses, unavailableBusIds, demandChangePct, peakDemandChangePct,
    busCapacity, timeWindow, connectionId, specialEvent.
    """
    data = request.get_json(silent=True) or {}
    payload = dict(data)
    payload.setdefault("scenarioType", "disruption")
    try:
        result = run_scenario(payload)
    except ValueError as error:
        return jsonify({"status": "error", "error": str(error)}), 400
    except RuntimeError as error:
        return jsonify({"status": "error", "error": str(error)}), 500
    result["isSimulated"] = True
    result["isPlaceholder"] = False
    return jsonify(result)


@disruptions_bp.post("/api/what-if")
def what_if():
    data = request.get_json(silent=True) or {}
    payload = dict(data)
    payload.setdefault("scenarioType", "what-if")
    payload.setdefault("type", str(data.get("type", "Traffic jam")))
    try:
        result = run_scenario(payload)
    except ValueError as error:
        return jsonify({"status": "error", "error": str(error)}), 400
    except RuntimeError as error:
        return jsonify({"status": "error", "error": str(error)}), 500
    result["isSimulated"] = True
    result["isPlaceholder"] = False
    return jsonify(result)


@disruptions_bp.post("/api/simulations")
def create_simulation():
    data = request.get_json(silent=True) or {}
    try:
        result = run_scenario(data)
    except ValueError as error:
        return jsonify({"status": "error", "error": str(error)}), 400
    except RuntimeError as error:
        return jsonify({"status": "error", "error": str(error)}), 500
    result["isSimulated"] = True
    result["isPlaceholder"] = False
    return jsonify(result)


@disruptions_bp.get("/api/simulations")
def list_simulations():
    return jsonify({"scenarios": list_saved_scenarios(), "count": len(list_saved_scenarios())})


@disruptions_bp.get("/api/simulations/<int:scenario_id>")
def get_simulation(scenario_id):
    scenario = get_scenario(scenario_id)
    if scenario is None:
        return jsonify({"status": "error", "error": "Scenario not found."}), 404
    return jsonify(scenario)


@disruptions_bp.get("/api/scenarios/<int:scenario_id>")
def get_saved_scenario(scenario_id):
    scenario = get_scenario(scenario_id)
    if scenario is None:
        return jsonify({"status": "error", "error": "Scenario not found."}), 404
    return jsonify(scenario)
