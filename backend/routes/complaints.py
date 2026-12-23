"""Passenger complaints endpoints, stored in SQLite (Part 1 schema).

Complaint text is classified with the separate
``services.complaint_classifier`` module (TF-IDF + Logistic Regression). The
prediction is a decision aid only: it is not a verified incident and
low-confidence predictions are marked for manual review.
"""

from datetime import datetime

from flask import Blueprint, jsonify, request

from database import get_connection
from services.complaint_classifier import classify_text, get_evaluation

complaints_bp = Blueprint("complaints", __name__)

ALLOWED_STATUSES = ["Open", "In Progress", "Resolved"]
ALLOWED_CATEGORIES = [
    "Bus delay",
    "Overcrowding",
    "Bus availability",
    "Route-related issue",
    "Staff-related issue",
    "Other",
]
PRIORITY_BY_CATEGORY = {
    "Bus delay": "Medium",
    "Overcrowding": "High",
    "Bus availability": "High",
    "Route-related issue": "Medium",
    "Staff-related issue": "High",
    "Other": "Low",
}

COMPLAINT_SELECT = """
    SELECT c.*, s.stop_name AS stop_name
    FROM complaints c
    LEFT JOIN bus_stops s ON s.stop_id = c.stop_id
"""

COMPLAINT_COLUMNS = {
    "predicted_category": "TEXT",
    "prediction_confidence": "REAL",
    "needs_review": "INTEGER NOT NULL DEFAULT 0",
    "review_reason": "TEXT",
    "category_corrected": "INTEGER NOT NULL DEFAULT 0",
}


def _ensure_columns(conn):
    """Add classifier columns to older complaint tables without losing data."""
    existing = {
        row["name"]
        for row in conn.execute("PRAGMA table_info(complaints)").fetchall()
    }
    for name, sql_type in COMPLAINT_COLUMNS.items():
        if name not in existing:
            conn.execute(f"ALTER TABLE complaints ADD COLUMN {name} {sql_type}")
    conn.commit()


def complaint_to_dict(row):
    """Convert one complaint database row to API JSON (camelCase keys)."""
    stop_name = row["stop_name"] if row["stop_name"] else row["stop_id"]
    confidence = row["prediction_confidence"]
    return {
        "id": row["complaint_id"],
        "passenger": row["passenger_name"],
        "route": row["route_id"],
        "stop": stop_name or "",
        "category": row["complaint_category"],
        "predictedCategory": row["predicted_category"],
        "predictionConfidence": round(float(confidence), 4) if confidence is not None else None,
        "needsReview": bool(row["needs_review"]),
        "reviewReason": row["review_reason"],
        "categoryCorrected": bool(row["category_corrected"]),
        "message": row["complaint_text"],
        "createdAt": row["submission_date"],
        "status": row["status"],
        "priority": PRIORITY_BY_CATEGORY.get(row["complaint_category"], "Medium"),
    }


def fetch_complaints(conn, limit=None, route=None, category=None, status=None):
    """Read complaints newest first, with optional filters."""
    sql = COMPLAINT_SELECT + " WHERE 1 = 1"
    params = []
    if route and route != "All":
        sql += " AND c.route_id = ?"
        params.append(route)
    if category and category != "All":
        sql += " AND c.complaint_category = ?"
        params.append(category)
    if status and status != "All":
        sql += " AND c.status = ?"
        params.append(status)
    sql += " ORDER BY c.submission_date DESC, c.complaint_id DESC"
    if limit is not None:
        sql += " LIMIT ?"
        params.append(int(limit))
    return conn.execute(sql, params).fetchall()


def _fetch_one(conn, complaint_id):
    return conn.execute(
        COMPLAINT_SELECT + " WHERE c.complaint_id = ?", (complaint_id,)
    ).fetchone()


@complaints_bp.get("/api/complaints")
def list_complaints():
    route = request.args.get("route")
    category = request.args.get("category")
    status = request.args.get("status")
    limit = request.args.get("limit", type=int)

    conn = get_connection()
    try:
        _ensure_columns(conn)
        rows = fetch_complaints(conn, limit=limit, route=route, category=category, status=status)
    finally:
        conn.close()

    complaints = [complaint_to_dict(row) for row in rows]
    summary = {
        "total": len(complaints),
        "open": sum(1 for c in complaints if c["status"] == "Open"),
        "inProgress": sum(1 for c in complaints if c["status"] == "In Progress"),
        "resolved": sum(1 for c in complaints if c["status"] == "Resolved"),
        "needsReview": sum(1 for c in complaints if c["needsReview"]),
        "byCategory": {},
    }
    for complaint in complaints:
        summary["byCategory"][complaint["category"]] = (
            summary["byCategory"].get(complaint["category"], 0) + 1
        )
    return jsonify({"complaints": complaints, "summary": summary})


@complaints_bp.post("/api/complaints/classify")
def classify_complaint():
    data = request.get_json(silent=True) or {}
    text = str(data.get("text", data.get("message", ""))).strip()
    if len(text) < 3:
        return jsonify({"error": "Complaint text must be at least 3 characters."}), 400
    return jsonify(classify_text(text))


@complaints_bp.get("/api/complaints/model-evaluation")
def complaint_model_evaluation():
    return jsonify(get_evaluation())


@complaints_bp.post("/api/complaints")
def create_complaint():
    data = request.get_json(silent=True) or {}
    passenger = str(data.get("passenger", "")).strip()
    route = str(data.get("route", "")).strip()
    stop = str(data.get("stop", "")).strip()
    category = str(data.get("category", "")).strip()
    message = str(data.get("message", "")).strip()

    errors = []
    if len(passenger) < 2:
        errors.append("Passenger name is required.")
    if not route:
        errors.append("Route is required.")
    if category and category not in ALLOWED_CATEGORIES:
        errors.append("Category is not valid.")
    if len(message) < 10:
        errors.append("Message must be at least 10 characters.")
    if errors:
        return jsonify({"error": " ".join(errors), "errors": errors}), 400

    classification = classify_text(message)
    final_category = category or classification["category"]

    submitted_at = datetime.now().isoformat(timespec="seconds")

    conn = get_connection()
    try:
        _ensure_columns(conn)
        route_row = conn.execute(
            "SELECT route_id FROM routes WHERE route_id = ?", (route,)
        ).fetchone()
        if route_row is None:
            return jsonify({"error": "Route is not valid."}), 400

        stop_id = None
        if stop:
            stop_row = conn.execute(
                """
                SELECT stop_id FROM bus_stops
                WHERE stop_id = ? OR stop_name = ? COLLATE NOCASE
                """,
                (stop, stop),
            ).fetchone()
            if stop_row is not None:
                stop_id = stop_row["stop_id"]

        cursor = conn.execute(
            """
            INSERT INTO complaints (
                route_id, stop_id, passenger_name, complaint_text,
                complaint_category, submission_date, status,
                predicted_category, prediction_confidence, needs_review, review_reason
            ) VALUES (?, ?, ?, ?, ?, ?, 'Open', ?, ?, ?, ?)
            """,
            (
                route,
                stop_id,
                passenger,
                message,
                final_category,
                submitted_at,
                classification["category"],
                classification["confidence"],
                int(classification["needsReview"]),
                classification["reviewReason"],
            ),
        )
        conn.commit()
        row = _fetch_one(conn, cursor.lastrowid)
    finally:
        conn.close()

    response = {"complaint": complaint_to_dict(row)}
    response["classification"] = classification
    return jsonify(response), 201


@complaints_bp.patch("/api/complaints/<int:complaint_id>")
def update_complaint(complaint_id):
    data = request.get_json(silent=True) or {}
    status = str(data.get("status", "")).strip()
    category = str(data.get("category", "")).strip()

    if not status and not category:
        return jsonify({"error": "Status or category is required."}), 400
    if status and status not in ALLOWED_STATUSES:
        return jsonify({"error": "Status must be Open, In Progress or Resolved."}), 400
    if category and category not in ALLOWED_CATEGORIES:
        return jsonify({"error": "Category is not valid."}), 400

    conn = get_connection()
    try:
        _ensure_columns(conn)
        existing = conn.execute(
            "SELECT complaint_id FROM complaints WHERE complaint_id = ?",
            (complaint_id,),
        ).fetchone()
        if existing is None:
            return jsonify({"error": "Complaint not found."}), 404

        if status:
            conn.execute(
                "UPDATE complaints SET status = ? WHERE complaint_id = ?",
                (status, complaint_id),
            )
        if category:
            conn.execute(
                """
                UPDATE complaints
                SET complaint_category = ?, category_corrected = 1
                WHERE complaint_id = ?
                """,
                (category, complaint_id),
            )
        conn.commit()
        row = _fetch_one(conn, complaint_id)
    finally:
        conn.close()

    return jsonify({"complaint": complaint_to_dict(row)})
