-- Smart Transit Intelligence System - SQLite schema (Part 1 database design)
-- Tables: routes, bus_stops, route_stops, route_connections, buses,
--         demand_history, allocations, complaints, disruptions, scenarios
-- All data is simulated for the hackathon prototype. It is not real transport data.

PRAGMA foreign_keys = ON;

-- 1. Routes
CREATE TABLE IF NOT EXISTS routes (
    route_id TEXT PRIMARY KEY,
    route_name TEXT NOT NULL,
    start_location TEXT NOT NULL,
    end_location TEXT NOT NULL,
    total_distance REAL NOT NULL,
    estimated_duration INTEGER NOT NULL,
    route_category TEXT NOT NULL,
    minimum_required_buses INTEGER NOT NULL DEFAULT 1
);

-- 2. Bus stops
CREATE TABLE IF NOT EXISTS bus_stops (
    stop_id TEXT PRIMARY KEY,
    stop_name TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    is_accessible INTEGER NOT NULL DEFAULT 1
);

-- 3. Ordered stops of each route (links routes to bus stops)
CREATE TABLE IF NOT EXISTS route_stops (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    route_id TEXT NOT NULL REFERENCES routes(route_id),
    stop_id TEXT NOT NULL REFERENCES bus_stops(stop_id),
    stop_sequence INTEGER NOT NULL,
    distance_from_previous_stop REAL NOT NULL DEFAULT 0,
    travel_time_from_previous_stop REAL NOT NULL DEFAULT 0,
    UNIQUE (route_id, stop_sequence)
);

-- 4. Connections between stops in the public transport network
CREATE TABLE IF NOT EXISTS route_connections (
    connection_id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_stop_id TEXT NOT NULL REFERENCES bus_stops(stop_id),
    to_stop_id TEXT NOT NULL REFERENCES bus_stops(stop_id),
    distance REAL NOT NULL,
    estimated_travel_time REAL NOT NULL,
    connection_type TEXT NOT NULL DEFAULT 'direct',
    UNIQUE (from_stop_id, to_stop_id)
);

-- 5. Fleet
CREATE TABLE IF NOT EXISTS buses (
    bus_id TEXT PRIMARY KEY,
    bus_number TEXT NOT NULL UNIQUE,
    capacity INTEGER NOT NULL,
    current_status TEXT NOT NULL,
    assigned_route TEXT REFERENCES routes(route_id),
    availability_status TEXT NOT NULL
);

-- 6. Historical / simulated route-level demand at stop level
CREATE TABLE IF NOT EXISTS demand_history (
    demand_id INTEGER PRIMARY KEY AUTOINCREMENT,
    route_id TEXT NOT NULL REFERENCES routes(route_id),
    stop_id TEXT NOT NULL REFERENCES bus_stops(stop_id),
    travel_date TEXT NOT NULL,
    day_of_week TEXT NOT NULL,
    time_window TEXT NOT NULL,
    passenger_count INTEGER NOT NULL,
    boarding_count INTEGER NOT NULL,
    alighting_count INTEGER NOT NULL,
    special_event TEXT
);

-- 7. Route-by-time allocation results (current, baseline and recommended)
CREATE TABLE IF NOT EXISTS allocations (
    allocation_id INTEGER PRIMARY KEY AUTOINCREMENT,
    route_id TEXT NOT NULL REFERENCES routes(route_id),
    time_window TEXT NOT NULL,
    current_buses INTEGER NOT NULL,
    baseline_buses INTEGER NOT NULL,
    recommended_buses INTEGER NOT NULL,
    predicted_demand INTEGER NOT NULL,
    estimated_capacity INTEGER NOT NULL,
    unserved_passengers INTEGER NOT NULL,
    estimated_waiting_time REAL NOT NULL,
    vehicle_utilization REAL NOT NULL,
    UNIQUE (route_id, time_window)
);

-- 8. Passenger complaints
CREATE TABLE IF NOT EXISTS complaints (
    complaint_id INTEGER PRIMARY KEY AUTOINCREMENT,
    route_id TEXT,
    stop_id TEXT,
    passenger_name TEXT NOT NULL DEFAULT 'Anonymous',
    complaint_text TEXT NOT NULL,
    complaint_category TEXT NOT NULL,
    submission_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Open',
    predicted_category TEXT,
    prediction_confidence REAL,
    needs_review INTEGER NOT NULL DEFAULT 0,
    review_reason TEXT,
    category_corrected INTEGER NOT NULL DEFAULT 0
);

-- 9. Disruptions
CREATE TABLE IF NOT EXISTS disruptions (
    disruption_id INTEGER PRIMARY KEY AUTOINCREMENT,
    route_id TEXT NOT NULL REFERENCES routes(route_id),
    disruption_type TEXT NOT NULL,
    severity TEXT NOT NULL,
    duration INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'Active'
);

-- 10. Simulator / what-if scenarios
CREATE TABLE IF NOT EXISTS scenarios (
    scenario_id INTEGER PRIMARY KEY AUTOINCREMENT,
    scenario_name TEXT NOT NULL,
    available_fleet INTEGER NOT NULL,
    demand_change_percentage REAL NOT NULL DEFAULT 0,
    affected_route TEXT,
    scenario_results TEXT,
    created TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_route_stops_route ON route_stops(route_id, stop_sequence);
CREATE INDEX IF NOT EXISTS idx_demand_history_key
    ON demand_history(route_id, travel_date, time_window);
CREATE INDEX IF NOT EXISTS idx_demand_history_stop ON demand_history(stop_id);
CREATE INDEX IF NOT EXISTS idx_allocations_route ON allocations(route_id, time_window);
CREATE INDEX IF NOT EXISTS idx_complaints_route ON complaints(route_id);
CREATE INDEX IF NOT EXISTS idx_route_connections_pair
    ON route_connections(from_stop_id, to_stop_id);

-- 11. User accounts for admin and passenger login
CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'passenger')),
    created_at TEXT NOT NULL
);

-- 12. Login sessions
CREATE TABLE IF NOT EXISTS sessions (
    session_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(user_id),
    token TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
);
