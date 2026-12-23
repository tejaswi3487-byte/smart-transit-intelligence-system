"""SQLite connection helper and schema setup for the Smart Transit backend."""

import sqlite3
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent / "data"
DB_PATH = DATA_DIR / "transit.db"
SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"


def get_connection():
    """Open a SQLite connection with row access by column name."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _table_names(conn):
    rows = conn.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table'"
    ).fetchall()
    return {row["name"] for row in rows}


def _column_names(conn, table):
    rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    return {row["name"] for row in rows}


def _drop_legacy_tables(conn):
    """Drop older prototype tables (before the Part 1 database design).

    The old prototype schema had routes.origin and a stops table. All rows were
    seed/sample data, so the database is rebuilt with the new schema and seed.
    """
    tables = _table_names(conn)
    if "routes" not in tables:
        return
    if "origin" not in _column_names(conn, "routes") and "bus_stops" in tables:
        return
    for table in [
        "allocations",
        "demand_history",
        "route_connections",
        "route_stops",
        "scenarios",
        "disruptions",
        "complaints",
        "buses",
        "stops",
        "bus_stops",
        "routes",
    ]:
        conn.execute(f"DROP TABLE IF EXISTS {table}")
    conn.execute("DELETE FROM sqlite_sequence")
    conn.commit()


def init_db():
    """Create the schema when needed and fill it with the simulated dataset."""
    conn = get_connection()
    try:
        _drop_legacy_tables(conn)
        with open(SCHEMA_PATH, "r", encoding="utf-8") as schema_file:
            conn.executescript(schema_file.read())
        conn.commit()

        has_routes = conn.execute("SELECT COUNT(*) FROM routes").fetchone()[0]
        if has_routes == 0:
            from seed import seed_database

            seed_database(conn)
            conn.commit()
    finally:
        conn.close()
