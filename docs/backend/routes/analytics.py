"""Analytics endpoints: demand forecast, fleet allocation, overcrowding, reports.

Forecast predictions come from the saved RandomForestRegressor.
Fleet allocation comes from the PuLP optimizer using forecast demand, the
SQLite routes/buses/allocations tables and a fixed baseline (current_buses).
Overcrowding and report values remain sample values.
"""

from flask import Blueprint, jsonify, request

from database import get_connection
from sample_data import (
    COMPLAINTS_BY_CATEGORY,
    CROWDING_BY_ROUTE,
    MONTHLY_RIDERSHIP,
    OCCUPANCY_BY_HOUR,
    ON_TIME_PERFORMANCE,
    OVERCROWDING_ALERTS,
    ROUTE_DEMAND,
)
from services.allocator import optimize_fleet_allocation
from services.demand_model import (
    get_evaluation,
    get_forecast,
    predict_demand,
)

analytics_bp = Blueprint("analytics", __name__)

PLACEHOLDER_NOTE = (
    "Sample values for the prototype. Overcrowding and report data are not "
    "connected to live transport systems yet."
)

ALLOCATION_INPUT_KEYS = {
    "dayOfWeek",
    "day_of_week",
    "day",
    "specialEvent",
    "special_event",
    "event",
    "availableFleet",
    "available_fleet",
    "fleetSize",
    "fleet_size",
    "unavailableBuses",
    "unavailable_buses",
    "demandChangePct",
    "demand_change_pct",
    "peakDemandChangePct",
    "peak_demand_change_pct",
    "busCapacity",
    "bus_capacity",
    "seats",
}


def _allocation_data():
    if request.method == "POST":
        return request.get_json(silent=True) or {}
    return request.args.to_dict()


def _allocation_response(data, persist):
    def value(*keys):
        for key in keys:
            if key in data and data[key] not in (None, ""):
                return data[key]
        return None

    result = optimize_fleet_allocation(
        day_of_week=value("dayOfWeek", "day_of_week", "day"),
        special_event=value("specialEvent", "special_event", "event") or False,
        available_fleet=value(
            "availableFleet", "available_fleet", "fleetSize", "fleet_size"
        ),
        unavailable_buses=value("unavailableBuses", "unavailable_buses"),
        demand_change_pct=value("demandChangePct", "demand_change_pct") or 0.0,
        peak_demand_change_pct=value(
            "peakDemandChangePct", "peak_demand_change_pct"
        )
        or 0.0,
        bus_capacity=value("busCapacity", "bus_capacity", "seats"),
        persist=persist,
    )
    return jsonify(result)


@analytics_bp.get("/api/demand/forecast")
def demand_forecast():
    """Model predictions for every route and time window from the saved model.

    Query parameters (all optional): dayOfWeek, specialEvent, routeId,
    timeWindow. Predictions come from the saved RandomForestRegressor.
    """
    try:
        result = get_forecast(
            day_of_week=request.args.get("dayOfWeek"),
            special_event=request.args.get("specialEvent"),
            route_id=request.args.get("routeId"),
            time_window=request.args.get("timeWindow"),
        )
    except ValueError as error:
        return jsonify({"status": "error", "error": str(error)}), 400
    return jsonify(result)


@analytics_bp.get("/api/demand/evaluation")
def demand_evaluation():
    """Held-out error of the saved RandomForest model vs the baseline."""
    return jsonify(get_evaluation())


@analytics_bp.route("/api/demand/predict", methods=["GET", "POST"])
def demand_predict():
    """Predict demand for one route, day of week, time window and event flag.

    GET query params or POST JSON body:
    routeId, dayOfWeek (optional), timeWindow, specialEvent (optional).
    Returns predicted passengers, selected route/time window and status.
    """
    if request.method == "POST":
        data = request.get_json(silent=True) or {}
    else:
        data = request.args.to_dict()

    result = predict_demand(
        route_id=data.get("routeId", data.get("route", data.get("route_id"))),
        day_of_week=data.get("dayOfWeek", data.get("day_of_week", data.get("day"))),
        time_window=data.get(
            "timeWindow", data.get("time_window", data.get("window"))
        ),
        special_event=data.get("specialEvent", data.get("special_event", False)),
        predict_date=data.get("date", data.get("predictDate")),
    )
    status_code = result.pop("httpStatus", 200) if result.get("status") == "error" else 200
    return jsonify(result), status_code


@analytics_bp.route("/api/allocation", methods=["GET", "POST"])
def fleet_allocation():
    """PuLP optimizer result for the current data.

    Optional inputs: dayOfWeek, specialEvent, availableFleet, unavailableBuses,
    demandChangePct, peakDemandChangePct, busCapacity.
    The default GET call (no inputs) also stores optimized recommendations in
    allocations.recommended_* columns; baseline columns are never changed.
    """
    data = _allocation_data()
    has_inputs = any(
        key in data and data[key] not in (None, "")
        for key in ALLOCATION_INPUT_KEYS
    )
    persist = request.method == "GET" and not has_inputs
    try:
        return _allocation_response(data, persist=persist)
    except ValueError as error:
        return jsonify({"status": "error", "error": str(error)}), 400
    except RuntimeError as error:
        return jsonify({"status": "error", "error": str(error)}), 500


@analytics_bp.route("/api/allocation/optimize", methods=["GET", "POST"])
def allocation_optimize():
    """Run the optimizer with scenario inputs; does not overwrite stored results."""
    data = _allocation_data()
    try:
        return _allocation_response(data, persist=False)
    except ValueError as error:
        return jsonify({"status": "error", "error": str(error)}), 400
    except RuntimeError as error:
        return jsonify({"status": "error", "error": str(error)}), 500


@analytics_bp.get("/api/overcrowding")
def overcrowding():
    active_alerts = [a for a in OVERCROWDING_ALERTS if a["occupancyPct"] >= 90]
    highest = max(CROWDING_BY_ROUTE, key=lambda item: item["occupancyPct"])
    busiest_hour = max(OCCUPANCY_BY_HOUR, key=lambda item: item["occupancyPct"])

    return jsonify(
        {
            "thresholdPct": 90,
            "alerts": OVERCROWDING_ALERTS,
            "occupancyByHour": OCCUPANCY_BY_HOUR,
            "occupancyByRoute": CROWDING_BY_ROUTE,
            "summary": {
                "activeAlerts": len(active_alerts),
                "highSeverity": sum(1 for a in active_alerts if a["severity"] == "High"),
                "highestOccupancy": {
                    "route": highest["route"],
                    "occupancyPct": highest["occupancyPct"],
                },
                "busiestHour": {
                    "hour": busiest_hour["hour"],
                    "occupancyPct": busiest_hour["occupancyPct"],
                },
            },
            "note": PLACEHOLDER_NOTE,
        }
    )


@analytics_bp.get("/api/reports/summary")
def reports_summary():
    conn = get_connection()
    try:
        total = conn.execute("SELECT COUNT(*) FROM complaints").fetchone()[0]
        resolved = conn.execute(
            "SELECT COUNT(*) FROM complaints WHERE status = 'Resolved'"
        ).fetchone()[0]
        buses_total = conn.execute("SELECT COUNT(*) FROM buses").fetchone()[0]
        buses_ready = conn.execute(
            """
            SELECT COUNT(*) FROM buses
            WHERE current_status IN ('On Route', 'Available')
            """
        ).fetchone()[0]
    finally:
        conn.close()

    complaints_resolved_pct = round(100 * resolved / total) if total else 0
    fleet_availability_pct = round(100 * buses_ready / buses_total) if buses_total else 0

    return jsonify(
        {
            "monthlyRidership": MONTHLY_RIDERSHIP,
            "onTimePerformance": ON_TIME_PERFORMANCE,
            "complaintsByCategory": COMPLAINTS_BY_CATEGORY,
            "routeDemand": ROUTE_DEMAND,
            "kpis": {
                "monthlyRidership": MONTHLY_RIDERSHIP[-1]["passengers"],
                "onTimePct": ON_TIME_PERFORMANCE[-1]["onTimePct"],
                "complaintsResolvedPct": complaints_resolved_pct,
                "fleetAvailabilityPct": fleet_availability_pct,
            },
            "note": PLACEHOLDER_NOTE,
        }
    )
