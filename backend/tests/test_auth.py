import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import database
from flask import Flask
from flask_cors import CORS
from routes.auth import auth_bp


@pytest.fixture
def client(tmp_path, monkeypatch):
    db_path = tmp_path / "test.db"
    monkeypatch.setattr(database, "DATA_DIR", tmp_path)
    monkeypatch.setattr(database, "DB_PATH", db_path)
    application = Flask(__name__)
    CORS(application, resources={r"/api/*": {"origins": "*"}})
    application.register_blueprint(auth_bp)
    application.config["TESTING"] = True

    conn = database.get_connection()
    with open(database.SCHEMA_PATH, "r", encoding="utf-8") as schema_file:
        conn.executescript(schema_file.read())
    conn.commit()
    conn.close()

    with application.test_client() as test_client:
        yield test_client


def signup(client, full_name, email, password, role):
    return client.post(
        "/api/auth/signup",
        json={
            "fullName": full_name,
            "email": email,
            "password": password,
            "role": role,
        },
    )


def login(client, email, password, role=""):
    payload = {"email": email, "password": password}
    if role:
        payload["role"] = role
    return client.post("/api/auth/login", json=payload)


def test_admin_signup_without_code(client):
    response = signup(client, "Admin User", "admin@example.com", "password123", "admin")
    assert response.status_code == 201
    data = response.get_json()
    assert data["user"]["role"] == "admin"
    assert data["token"]


def test_passenger_signup(client):
    response = signup(client, "Passenger User", "passenger@example.com", "password123", "passenger")
    assert response.status_code == 201
    data = response.get_json()
    assert data["user"]["role"] == "passenger"


def test_duplicate_signup_rejected(client):
    signup(client, "User One", "user@example.com", "password123", "passenger")
    response = signup(client, "User Two", "user@example.com", "password123", "passenger")
    assert response.status_code == 409


def test_role_validation_on_signup(client):
    response = signup(client, "Bad Role", "badrole@example.com", "password123", "manager")
    assert response.status_code == 400


def test_login_correct_role(client):
    signup(client, "Admin User", "admin@example.com", "password123", "admin")
    response = login(client, "admin@example.com", "password123", "admin")
    assert response.status_code == 200
    assert response.get_json()["token"]


def test_passenger_cannot_use_admin_login(client):
    signup(client, "Passenger User", "passenger@example.com", "password123", "passenger")
    response = login(client, "passenger@example.com", "password123", "admin")
    assert response.status_code == 403
    assert "not an admin" in response.get_json()["error"]


def test_admin_cannot_use_passenger_login(client):
    signup(client, "Admin User", "admin@example.com", "password123", "admin")
    response = login(client, "admin@example.com", "password123", "passenger")
    assert response.status_code == 403
    assert "not a passenger" in response.get_json()["error"]


def test_wrong_password_rejected(client):
    signup(client, "User", "user@example.com", "password123", "passenger")
    response = login(client, "user@example.com", "wrongpassword", "passenger")
    assert response.status_code == 401


def test_invalid_login_role_rejected(client):
    response = login(client, "user@example.com", "password123", "manager")
    assert response.status_code == 400


def test_me_returns_user_for_token(client):
    signup(client, "User", "user@example.com", "password123", "passenger")
    token = login(client, "user@example.com", "password123", "passenger").get_json()["token"]
    response = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert response.get_json()["user"]["email"] == "user@example.com"


def test_logout_invalidates_session(client):
    signup(client, "User", "user@example.com", "password123", "passenger")
    token = login(client, "user@example.com", "password123", "passenger").get_json()["token"]
    logout = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {token}"})
    assert logout.status_code == 200
    response = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 401
