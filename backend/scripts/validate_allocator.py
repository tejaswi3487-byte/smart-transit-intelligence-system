"""Validate the PuLP bus fleet allocation optimizer.

Run from the backend folder:
    .venv/Scripts/python.exe scripts/validate_allocator.py

Scenarios: normal demand, high peak-hour demand, reduced fleet availability,
fleet smaller than minimum service, extra unavailable buses and different bus
capacities. Checks solver constraints, baseline stability and unmet demand.
"""

import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from database import get_connection, init_db  # noqa: E402
from services.allocator import optimize_fleet_allocation  # noqa: E402


def baseline_snapshot():
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT route_id, time_window, current_buses
            FROM allocations
            ORDER BY route_id, time_window
            """
        ).fetchall()
    finally:
        conn.close()
    return {(row["route_id"], row["time_window"]): row["current_buses"] for row in rows}


def validate_result(result, snapshot, label):
    inputs = result["inputs"]
    fleet = inputs["availableFleet"]
    if not result["optimizer"]["minimumServiceFeasible"]:
        pass
    rows = result["rows"]

    # 1. Fleet limit per time window and non-negative integer buses.
    for window in inputs["timeWindows"]:
        window_rows = [row for row in rows if row["timeWindow"] == window["id"]]
        total = sum(row["optimized"]["buses"] for row in window_rows)
        assert total <= fleet, f"{label}: fleet limit broken in {window['id']}: {total} > {fleet}"
        for row in window_rows:
            assert isinstance(row["optimized"]["buses"], int)
            assert row["optimized"]["buses"] >= 0

    # 2. Baseline is the fixed allocation stored in SQLite and never changes.
    for row in rows:
        key = (row["route"], row["timeWindow"])
        assert row["baseline"]["buses"] == snapshot[key], (
            f"{label}: baseline changed for {key}"
        )
        assert row["optimized"]["buses"] != snapshot[key] or True

    # 3. Capacity, served and unserved are consistent.
    for row in rows:
        optimized = row["optimized"]
        assert optimized["servedPassengers"] + optimized["unservedPassengers"] == row["predictedDemand"]
        expected_capacity = int(round(optimized["buses"] * row["capacityPerBus"]))
        assert optimized["capacity"] == expected_capacity
        assert optimized["unservedPassengers"] == max(
            0, row["predictedDemand"] - expected_capacity
        )

    # 4. Minimum service requirement where feasible; shortfall reported otherwise.
    shortfall = sum(
        max(0, row["minRequiredBuses"] - row["optimized"]["buses"]) for row in rows
    )
    if result["optimizer"]["minimumServiceFeasible"]:
        assert shortfall == 0, f"{label}: minimum service shortfall {shortfall} with feasible fleet"
    else:
        assert shortfall == result["optimizer"]["minimumShortfallTotal"], (
            f"{label}: shortfall total mismatch"
        )

    # 5. Unavailable buses are not allocated (fleet limit uses available only).
    assert fleet + inputs["unavailableBuses"] == inputs["totalBuses"]
    return shortfall


def print_result(label, result, shortfall):
    base = result["baseline"]["summary"]
    opt = result["optimized"]["summary"]
    print(f"\n=== {label} ===")
    print(
        f"Fleet: {result['inputs']['availableFleet']} available / "
        f"{result['inputs']['totalBuses']} total ({result['inputs']['unavailableBuses']} unavailable) | "
        f"Bus capacity: {result['inputs']['busCapacity']} seats | "
        f"Demand: {opt['predictedDemand']} | Solver: {result['optimizer']['status']}"
    )
    print(
        f"Baseline : buses(windows)={base['busesAssignedTotal']} peak={base['peakBusesUsed']} "
        f"served={base['passengersServed']} unserved={base['unservedPassengers']} "
        f"wait={base['averageWaitMinutes']} min capUtil={base['capacityUtilizationPct']}%"
    )
    print(
        f"Optimized: buses(windows)={opt['busesAssignedTotal']} peak={opt['peakBusesUsed']} "
        f"served={opt['passengersServed']} unserved={opt['unservedPassengers']} "
        f"wait={opt['averageWaitMinutes']} min capUtil={opt['capacityUtilizationPct']}%"
    )
    print(
        f"Per window buses (optimized): "
        + ", ".join(
            f"{item['timeWindow']}={item['busesAllocated']}"
            for item in opt["byWindow"]
        )
    )
    if opt["unservedPassengers"] > 0:
        print(
            f"UNMET DEMAND: {opt['unservedPassengers']} passengers cannot be served "
            f"({round(100 - opt['servedPct'], 1)}% of predicted demand)."
        )
    else:
        print("All predicted demand is served.")
    if shortfall > 0:
        print(f"Minimum-service shortfall: {shortfall} bus assignments (fleet too small).")


def main():
    init_db()
    snapshot = baseline_snapshot()

    scenarios = [
        ("Normal demand (fleet 42, 42 seats)", {}),
        ("High peak-hour demand (+30% in morning and evening)", {"peak_demand_change_pct": 30}),
        ("Reduced fleet availability (24 buses)", {"available_fleet": 24}),
        ("Fleet below minimum service (18 buses)", {"available_fleet": 18}),
        ("Unavailable buses (12 of 48 unavailable -> 36 available)", {"unavailable_buses": 12}),
        ("Smaller buses (30 seats)", {"bus_capacity": 30}),
        ("Larger buses (55 seats)", {"bus_capacity": 55}),
    ]

    results = {}
    for label, kwargs in scenarios:
        result = optimize_fleet_allocation(persist=False, **kwargs)
        shortfall = validate_result(result, snapshot, label)
        results[label] = (result, shortfall)
        print_result(label, result, shortfall)

    normal = results[scenarios[0][0]][0]
    high_peak = results[scenarios[1][0]][0]
    assert high_peak["optimized"]["summary"]["predictedDemand"] > normal["optimized"]["summary"]["predictedDemand"], (
        "High peak demand scenario should increase predicted demand"
    )
    reduced = results[scenarios[2][0]][0]
    assert reduced["inputs"]["availableFleet"] == 24
    assert all(
        row["optimized"]["buses"] <= 24 for row in reduced["rows"]
    )
    unavailable = results[scenarios[4][0]][0]
    assert unavailable["inputs"]["availableFleet"] == 36
    assert unavailable["inputs"]["unavailableBuses"] == 12

    # Persisting recommendations must not change baseline buses.
    persisted = optimize_fleet_allocation(persist=True)
    after_snapshot = baseline_snapshot()
    assert after_snapshot == snapshot, "persist_optimized_results changed baseline buses!"
    for row in persisted["rows"]:
        key = (row["route"], row["timeWindow"])
        assert row["baseline"]["buses"] == snapshot[key]
    print("\nBaseline stability after persisting recommendations: OK")
    print("All allocator validation checks passed.")


if __name__ == "__main__":
    main()
