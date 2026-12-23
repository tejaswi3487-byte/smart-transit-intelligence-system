"""Seed the SQLite database with a realistic simulated dataset (Part 1 schema).

Tables filled: routes, bus_stops, route_stops, route_connections, buses,
demand_history, allocations, complaints, disruptions, scenarios.

All data is simulated for the hackathon prototype. It is not real transport data.
Demand history covers 12 routes x 21 days x 4 time windows at stop level.
"""

import json
import random
from datetime import date, timedelta

import numpy as np
import pandas as pd

from sample_data import (
    ALLOCATION_PLAN,
    RECENT_DISRUPTIONS,
    ROUTE_DEMAND,
    ROUTES,
    SEED_COMPLAINTS,
    SERVICE_WINDOWS,
    STOPS,
)
from services.baseline_allocator import DAILY_CAPACITY_PER_BUS, proportional_baseline
from services.network import haversine_km, route_segments
from services.simulator import preview_disruption

HISTORY_START = date(2026, 12, 1)
HISTORY_DAYS = 21
HISTORY_SEED = 2026

# Weekday factor: Monday = 0 ... Sunday = 6.
DAY_FACTOR = {0: 1.00, 1: 1.00, 2: 1.02, 3: 1.00, 4: 1.08, 5: 0.85, 6: 0.70}

# Special events: (event name, demand multiplier, routes or None for all routes).
# Event dates are in the training period, so held-out evaluation stays clean.
SPECIAL_EVENTS = {
    date(2026, 12, 5): ("City Festival", 1.15, None),
    date(2026, 12, 11): ("Tech Expo at Hinjawadi", 1.25, {"R-101", "R-104", "R-111"}),
}

BUS_CAPACITIES = [45, 50, 55, 32, 40, 28]
SPARE_BUS_COUNT = 11
MAINTENANCE_BUS_COUNT = 6

# route_category and minimum_required_buses for each sample route.
ROUTE_METADATA = {
    "R-101": ("Trunk", 3),
    "R-102": ("Trunk", 2),
    "R-103": ("Trunk", 3),
    "R-104": ("Trunk", 3),
    "R-105": ("Trunk", 2),
    "R-106": ("Trunk", 2),
    "R-107": ("Feeder", 2),
    "R-108": ("Feeder", 1),
    "R-109": ("Feeder", 1),
    "R-110": ("Feeder", 1),
    "R-111": ("Feeder", 1),
    "R-112": ("Feeder", 1),
}

DEMAND_COLUMNS = [
    "route_id",
    "stop_id",
    "travel_date",
    "day_of_week",
    "time_window",
    "passenger_count",
    "boarding_count",
    "alighting_count",
    "special_event",
]


def _network_stops():
    """Stop dicts in the shape used by services.network."""
    return {
        stop["id"]: {
            "id": stop["id"],
            "name": stop["name"],
            "lat": stop["lat"],
            "lng": stop["lng"],
        }
        for stop in STOPS
    }


def _python_value(value):
    """Convert NumPy/Pandas scalars to plain Python values for sqlite3."""
    if value is None:
        return None
    if isinstance(value, np.integer):
        return int(value)
    if isinstance(value, np.floating):
        return float(value)
    if isinstance(value, float) and np.isnan(value):
        return None
    if isinstance(value, str):
        return value
    if pd.isna(value):
        return None
    return value


def build_route_rows():
    rows = []
    for route in ROUTES:
        category, min_buses = ROUTE_METADATA.get(route["id"], ("Feeder", 1))
        rows.append(
            (
                route["id"],
                route["name"],
                route["from"],
                route["to"],
                route["distanceKm"],
                route["tripMinutes"],
                category,
                min_buses,
            )
        )
    return rows


def build_stop_rows():
    rows = []
    for stop in STOPS:
        rows.append(
            (
                stop["id"],
                stop["name"],
                stop["lat"],
                stop["lng"],
                1 if stop["hasShelter"] else 0,
            )
        )
    return rows


def build_route_stop_rows():
    """Ordered stops per route with distance/time from the previous stop."""
    stops_by_id = _network_stops()
    rows = []
    for route in ROUTES:
        ordered = [
            stops_by_id[stop_id]
            for stop_id in route["stopIds"]
            if stop_id in stops_by_id
        ]
        raw_distances = [
            haversine_km(
                ordered[index]["lat"],
                ordered[index]["lng"],
                ordered[index + 1]["lat"],
                ordered[index + 1]["lng"],
            )
            for index in range(len(ordered) - 1)
        ]
        total_distance = sum(raw_distances) or 1.0
        for index, stop in enumerate(ordered):
            if index == 0:
                distance = 0.0
                minutes = 0.0
            else:
                distance = round(raw_distances[index - 1], 2)
                minutes = float(
                    max(
                        2,
                        round(
                            route["tripMinutes"]
                            * raw_distances[index - 1]
                            / total_distance
                        ),
                    )
                )
            rows.append(
                (
                    route["id"],
                    stop["id"],
                    index + 1,
                    distance,
                    minutes,
                )
            )
    return rows


def build_connection_rows():
    """One row per unordered stop pair served directly by one or more routes."""
    stops_by_id = _network_stops()
    edges = {}
    for route in ROUTES:
        for segment in route_segments(route, stops_by_id):
            key = tuple(sorted((segment["fromStopId"], segment["toStopId"])))
            if key not in edges:
                edges[key] = {
                    "from_stop_id": segment["fromStopId"],
                    "to_stop_id": segment["toStopId"],
                    "distance": segment["distanceKm"],
                    "estimated_travel_time": float(segment["travelMinutes"]),
                    "routes": [route["id"]],
                }
            else:
                edges[key]["estimated_travel_time"] = min(
                    edges[key]["estimated_travel_time"],
                    float(segment["travelMinutes"]),
                )
                edges[key]["routes"].append(route["id"])

    rows = []
    for edge in sorted(
        edges.values(), key=lambda item: (item["from_stop_id"], item["to_stop_id"])
    ):
        connection_type = "direct" if len(edge["routes"]) == 1 else "shared"
        rows.append(
            (
                edge["from_stop_id"],
                edge["to_stop_id"],
                edge["distance"],
                edge["estimated_travel_time"],
                connection_type,
            )
        )
    return rows


def build_bus_rows():
    """48 buses: 31 on route, 11 spare and available, 6 in maintenance."""
    rows = []

    def add_bus(status, availability_status, route_id):
        index = len(rows)
        rows.append(
            (
                f"BUS-{index + 1:03d}",
                f"MH 12 QT {1000 + index}",
                BUS_CAPACITIES[index % len(BUS_CAPACITIES)],
                status,
                route_id,
                availability_status,
            )
        )

    for route in ROUTES:
        for _ in range(route["busesAssigned"]):
            add_bus("On Route", "Available", route["id"])
    for _ in range(SPARE_BUS_COUNT):
        add_bus("Available", "Available", None)
    for _ in range(MAINTENANCE_BUS_COUNT):
        add_bus("Maintenance", "Under Maintenance", None)
    return rows


def _split_integer(total, weights):
    """Split an integer total across weights with the largest-remainder method."""
    weights = np.asarray(weights, dtype=float)
    exact = total * weights / weights.sum()
    base = np.floor(exact).astype(int)
    remainder = total - int(base.sum())
    if remainder > 0:
        order = np.argsort(-(exact - base))
        for index in order[:remainder]:
            base[index] += 1
    return base.tolist()


def build_demand_history_frame():
    """Stop-level demand history as a pandas DataFrame.

    Route-window totals use the same formula and random seed as
    scripts/generate_demand_history.py. Each total is split across the stops of
    the route into boardings (more at early stops) and alightings (more at
    later stops). passenger_count = boardings + alightings at that stop.
    """
    rng = random.Random(HISTORY_SEED)
    stops_by_id = {stop["id"]: stop for stop in STOPS}
    records = []

    for demand_row in ROUTE_DEMAND:
        route_id = demand_row["route"]
        route = next(item for item in ROUTES if item["id"] == route_id)
        route_stops = [
            stops_by_id[stop_id]
            for stop_id in route["stopIds"]
            if stop_id in stops_by_id
        ]
        stop_count = len(route_stops)
        boarding_weights = list(range(stop_count, 0, -1))
        alighting_weights = list(range(1, stop_count + 1))
        route_factor = 0.95 + rng.random() * 0.10

        for day_index in range(HISTORY_DAYS):
            current = HISTORY_START + timedelta(days=day_index)
            event = SPECIAL_EVENTS.get(current)
            day_name = current.strftime("%A")
            for window in SERVICE_WINDOWS:
                noise = 1.0 + (rng.random() - 0.5) * 0.12
                base = demand_row["predicted"] * window["share"]
                total = (
                    base
                    * DAY_FACTOR[current.weekday()]
                    * route_factor
                    * noise
                )
                event_name = None
                if event is not None:
                    event_name, boost, event_routes = event
                    if event_routes is None or route_id in event_routes:
                        total *= boost
                    else:
                        event_name = None
                total = max(0, round(total))

                boardings = _split_integer(total, boarding_weights)
                alightings = _split_integer(total, alighting_weights)
                for index, stop in enumerate(route_stops):
                    records.append(
                        {
                            "route_id": route_id,
                            "stop_id": stop["id"],
                            "travel_date": current.isoformat(),
                            "day_of_week": day_name,
                            "time_window": window["id"],
                            "passenger_count": int(
                                boardings[index] + alightings[index]
                            ),
                            "boarding_count": int(boardings[index]),
                            "alighting_count": int(alightings[index]),
                            "special_event": event_name,
                        }
                    )

    frame = pd.DataFrame(records, columns=DEMAND_COLUMNS)
    return frame


def build_allocation_rows():
    """Route x time-window allocation rows (current, baseline, recommended)."""
    demand_by_route = {item["route"]: item["predicted"] for item in ROUTE_DEMAND}
    route_ids = [item["route"] for item in ROUTE_DEMAND]
    durations = {route["id"]: route["tripMinutes"] for route in ROUTES}
    current = {item["route"]: item["assigned"] for item in ALLOCATION_PLAN}
    recommended = {item["route"]: item["recommended"] for item in ALLOCATION_PLAN}
    total_fleet = sum(recommended.values())
    baseline = proportional_baseline(route_ids, demand_by_route, total_fleet)
    max_share = max(window["share"] for window in SERVICE_WINDOWS)

    def buses_in_window(total_buses, share):
        return max(1, round(total_buses * share / max_share))

    rows = []
    for route_id in route_ids:
        daily_demand = demand_by_route[route_id]
        # Round the window demands so their sum equals the route daily demand.
        window_demands = [
            round(daily_demand * window["share"]) for window in SERVICE_WINDOWS
        ]
        window_demands[-1] = daily_demand - sum(window_demands[:-1])
        for window, demand_w in zip(SERVICE_WINDOWS, window_demands):
            share = window["share"]
            current_w = buses_in_window(current[route_id], share)
            baseline_w = buses_in_window(baseline[route_id], share)
            recommended_w = buses_in_window(recommended[route_id], share)
            capacity = round(recommended_w * DAILY_CAPACITY_PER_BUS * share)
            unserved = max(0, demand_w - capacity)
            utilization = (
                round(100 * min(demand_w, capacity) / capacity, 1)
                if capacity
                else 0.0
            )
            waiting = round(durations[route_id] / max(recommended_w, 1), 1)
            rows.append(
                (
                    route_id,
                    window["id"],
                    current_w,
                    baseline_w,
                    recommended_w,
                    demand_w,
                    capacity,
                    unserved,
                    waiting,
                    utilization,
                )
            )
    return rows


def build_complaint_rows():
    stop_id_by_name = {stop["name"]: stop["id"] for stop in STOPS}
    rows = []
    for item in SEED_COMPLAINTS:
        rows.append(
            (
                item["route"],
                stop_id_by_name.get(item["stop"]),
                item["passenger"],
                item["message"],
                item["category"],
                item["createdAt"],
                item["status"],
            )
        )
    return rows


def build_disruption_rows():
    rows = []
    for index, item in enumerate(RECENT_DISRUPTIONS):
        status = "Active" if index == 0 else "Resolved"
        rows.append(
            (
                item["route"],
                item["type"],
                item["severity"],
                item["durationMin"],
                status,
            )
        )
    return rows


def seed_database(conn):
    """Insert the simulated dataset into an empty database (Part 1 schema)."""
    conn.executemany(
        """
        INSERT INTO routes (
            route_id, route_name, start_location, end_location,
            total_distance, estimated_duration, route_category,
            minimum_required_buses
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        build_route_rows(),
    )
    conn.executemany(
        """
        INSERT INTO bus_stops (
            stop_id, stop_name, latitude, longitude, is_accessible
        ) VALUES (?, ?, ?, ?, ?)
        """,
        build_stop_rows(),
    )
    conn.executemany(
        """
        INSERT INTO route_stops (
            route_id, stop_id, stop_sequence,
            distance_from_previous_stop, travel_time_from_previous_stop
        ) VALUES (?, ?, ?, ?, ?)
        """,
        build_route_stop_rows(),
    )
    conn.executemany(
        """
        INSERT INTO route_connections (
            from_stop_id, to_stop_id, distance, estimated_travel_time,
            connection_type
        ) VALUES (?, ?, ?, ?, ?)
        """,
        build_connection_rows(),
    )
    conn.executemany(
        """
        INSERT INTO buses (
            bus_id, bus_number, capacity, current_status, assigned_route,
            availability_status
        ) VALUES (?, ?, ?, ?, ?, ?)
        """,
        build_bus_rows(),
    )

    history_frame = build_demand_history_frame()
    history_values = [
        tuple(_python_value(value) for value in row)
        for row in history_frame.itertuples(index=False, name=None)
    ]
    conn.executemany(
        """
        INSERT INTO demand_history (
            route_id, stop_id, travel_date, day_of_week, time_window,
            passenger_count, boarding_count, alighting_count, special_event
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        history_values,
    )

    conn.executemany(
        """
        INSERT INTO allocations (
            route_id, time_window, current_buses, baseline_buses,
            recommended_buses, predicted_demand, estimated_capacity,
            unserved_passengers, estimated_waiting_time, vehicle_utilization
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        build_allocation_rows(),
    )
    conn.executemany(
        """
        INSERT INTO complaints (
            route_id, stop_id, passenger_name, complaint_text,
            complaint_category, submission_date, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        build_complaint_rows(),
    )
    conn.executemany(
        """
        INSERT INTO disruptions (
            route_id, disruption_type, severity, duration, status
        ) VALUES (?, ?, ?, ?, ?)
        """,
        build_disruption_rows(),
    )

    sample_result = preview_disruption(
        "Road closure",
        "R-103",
        "High",
        45,
        fleet_size=42,
        demand_change_pct=0.0,
        route_availability="Open",
    )
    conn.execute(
        """
        INSERT INTO scenarios (
            scenario_name, available_fleet, demand_change_percentage,
            affected_route, scenario_results, created
        ) VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            "Yerawada Bridge road closure (sample)",
            42,
            0.0,
            "R-103",
            json.dumps(sample_result),
            "2026-12-21T18:00:00",
        ),
    )
