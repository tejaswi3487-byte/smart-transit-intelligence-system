"""Smart Transit Intelligence System - Flask API entry point.

Run from the backend folder:
    .venv/Scripts/python.exe app.py
The API starts on http://127.0.0.1:5000
"""

import os

from flask import Flask, jsonify
from flask_cors import CORS

from database import init_db
from routes.analytics import analytics_bp
from routes.complaints import complaints_bp
from routes.disruptions import disruptions_bp
from routes.fleet import fleet_bp
from routes.overview import overview_bp
from routes.transit import transit_bp
from routes.auth import auth_bp


def create_app():
    app = Flask(__name__)
    # Allow the React dev server to call the API from another port.
    CORS(app, resources={r"/api/*": {"origins": "*"}})
    init_db()

    @app.get("/api/health")
    def health():
        return jsonify(
            {
                "status": "ok",
                "service": "smart-transit-backend",
                "version": "0.1.0",
            }
        )

    app.register_blueprint(overview_bp)
    app.register_blueprint(transit_bp)
    app.register_blueprint(fleet_bp)
    app.register_blueprint(analytics_bp)
    app.register_blueprint(disruptions_bp)
    app.register_blueprint(complaints_bp)
    app.register_blueprint(auth_bp)

    @app.errorhandler(404)
    def not_found(_error):
        return jsonify({"error": "Not found"}), 404

    @app.errorhandler(405)
    def method_not_allowed(_error):
        return jsonify({"error": "Method not allowed"}), 405

    return app


app = create_app()


if __name__ == "__main__":
    app.run(
        host="127.0.0.1",
        port=5000,
        debug=os.environ.get("FLASK_DEBUG") == "1",
    )
