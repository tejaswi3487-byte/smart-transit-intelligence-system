"""Authentication endpoints for admin and passenger accounts."""

import re
import secrets
from datetime import datetime

from flask import Blueprint, jsonify, request

from database import get_connection
from werkzeug.security import check_password_hash, generate_password_hash

auth_bp = Blueprint("auth", __name__)

ALLOWED_ROLES = {"admin", "passenger"}
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _user_to_dict(row):
    return {
        "id": row["user_id"],
        "fullName": row["full_name"],
        "email": row["email"],
        "role": row["role"],
    }


@auth_bp.post("/api/auth/signup")
def signup():
    data = request.get_json(silent=True) or {}
    full_name = str(data.get("fullName", data.get("name", ""))).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    role = str(data.get("role", "passenger")).strip().lower()

    errors = []
    if len(full_name) < 2:
        errors.append("Full name is required.")
    if not EMAIL_PATTERN.match(email):
        errors.append("A valid email is required.")
    if len(password) < 6:
        errors.append("Password must be at least 6 characters.")
    if role not in ALLOWED_ROLES:
        errors.append("Role must be admin or passenger.")
    if errors:
        return jsonify({"error": " ".join(errors), "errors": errors}), 400

    conn = get_connection()
    try:
        existing = conn.execute(
            "SELECT user_id FROM users WHERE email = ?", (email,)
        ).fetchone()
        if existing is not None:
            return jsonify({"error": "An account with this email already exists."}), 409

        created_at = datetime.now().isoformat(timespec="seconds")
        cursor = conn.execute(
            """
            INSERT INTO users (full_name, email, password_hash, role, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (full_name, email, generate_password_hash(password), role, created_at),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM users WHERE user_id = ?", (cursor.lastrowid,)
        ).fetchone()
        token = secrets.token_urlsafe(32)
        created_at = datetime.now().isoformat(timespec="seconds")
        conn.execute(
            "INSERT INTO sessions (user_id, token, created_at) VALUES (?, ?, ?)",
            (row["user_id"], token, created_at),
        )
        conn.commit()
    finally:
        conn.close()

    return jsonify({"token": token, "user": _user_to_dict(row)}), 201


@auth_bp.post("/api/auth/login")
def login():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    role = str(data.get("role", "")).strip().lower()
    if role and role not in ALLOWED_ROLES:
        return jsonify({"error": "Role must be admin or passenger."}), 400

    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM users WHERE email = ?", (email,)
        ).fetchone()
        if row is None or not check_password_hash(row["password_hash"], password):
            return jsonify({"error": "Invalid email or password."}), 401

        # Each login page accepts only its own role.
        if role and row["role"] != role:
            if role == "admin":
                message = "This account is not an admin account. Use the passenger login page."
            else:
                message = "This account is not a passenger account. Use the admin login page."
            return jsonify({"error": message}), 403

        token = secrets.token_urlsafe(32)
        created_at = datetime.now().isoformat(timespec="seconds")
        conn.execute(
            "INSERT INTO sessions (user_id, token, created_at) VALUES (?, ?, ?)",
            (row["user_id"], token, created_at),
        )
        conn.commit()
    finally:
        conn.close()

    return jsonify({"token": token, "user": _user_to_dict(row)})


@auth_bp.get("/api/auth/me")
def me():
    header = request.headers.get("Authorization", "")
    token = header.replace("Bearer ", "").strip()
    if not token:
        return jsonify({"error": "Missing token."}), 401

    conn = get_connection()
    try:
        row = conn.execute(
            """
            SELECT u.* FROM sessions s
            JOIN users u ON u.user_id = s.user_id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()
    finally:
        conn.close()

    if row is None:
        return jsonify({"error": "Invalid or expired session."}), 401
    return jsonify({"user": _user_to_dict(row)})


@auth_bp.post("/api/auth/logout")
def logout():
    header = request.headers.get("Authorization", "")
    token = header.replace("Bearer ", "").strip()
    conn = get_connection()
    try:
        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
        conn.commit()
    finally:
        conn.close()
    return jsonify({"status": "ok"})
