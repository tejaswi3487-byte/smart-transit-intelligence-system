"""Baseline allocation and allocation comparison metrics.

PLANNED BASELINE METHOD (for a fair comparison with the optimizer):
"Demand-proportional baseline"
- Every route gets 1 bus first (minimum service constraint).
- The remaining buses are shared in proportion to each route's predicted demand,
  using largest-remainder rounding.
- Baseline and optimized plans get the SAME total fleet size, the SAME demand
  forecast, the SAME vehicle capacity and the SAME time windows. Only the
  allocation rule differs (proportional rule vs PuLP optimization).
- The same metric functions below are used for both plans, so the comparison is fair.

METRIC DEFINITIONS (also shown on the dashboard):
- Expected average wait (minutes): demand-weighted average of tripMinutes / buses.
  Buses run a round trip of 2 x tripMinutes, so the headway is 2 x tripMinutes / buses
  and the expected wait for a passenger is half of that = tripMinutes / buses.
- Vehicle utilisation (%): buses in service / buses ready for service x 100.
- Passengers served per day: sum over routes of min(predicted demand,
  buses x 640). 640 passenger-trips per bus per day is a sample capacity assumption.

The current dashboard "before optimization" figures use today's fixed allocation
as the baseline. The optimizer comparison in the next stage will use
proportional_baseline() with the same fleet size.
"""

DAILY_CAPACITY_PER_BUS = 640


def proportional_baseline(route_ids, demand_by_route, total_buses):
    """Share a fixed fleet in proportion to predicted demand (baseline method)."""
    route_ids = list(route_ids)
    if not route_ids:
        return {}

    total_buses = int(total_buses)
    count = len(route_ids)
    total_buses = max(total_buses, count)  # at least 1 bus per route

    allocation = {route_id: 1 for route_id in route_ids}
    remaining = total_buses - count
    total_demand = sum(max(0, demand_by_route.get(route_id, 0)) for route_id in route_ids) or 1

    quotas = {
        route_id: remaining * max(0, demand_by_route.get(route_id, 0)) / total_demand
        for route_id in route_ids
    }
    for route_id, quota in quotas.items():
        allocation[route_id] += int(quota)

    left = total_buses - sum(allocation.values())
    by_remainder = sorted(
        quotas.items(), key=lambda item: item[1] - int(item[1]), reverse=True
    )
    for index in range(max(0, left)):
        allocation[by_remainder[index % len(by_remainder)][0]] += 1

    return allocation


def evaluate_allocation(routes_by_id, demand_by_route, buses_by_route, ready_fleet):
    """Return wait, utilisation and served-demand metrics for one allocation."""
    total_demand = 0
    weighted_wait = 0.0
    passengers_served = 0
    buses_in_service = 0

    for route_id, demand in demand_by_route.items():
        route = routes_by_id.get(route_id)
        if route is None:
            continue
        buses = max(0, int(buses_by_route.get(route_id, 0)))
        buses_in_service += buses
        total_demand += demand
        wait = route["tripMinutes"] / buses if buses > 0 else route["tripMinutes"]
        weighted_wait += demand * wait
        passengers_served += min(demand, buses * DAILY_CAPACITY_PER_BUS)

    return {
        "busesInService": buses_in_service,
        "avgWaitMinutes": round(weighted_wait / total_demand, 1) if total_demand else 0.0,
        "fleetUtilizationPct": round(100 * buses_in_service / ready_fleet) if ready_fleet else 0,
        "passengersServed": passengers_served,
        "unservedDemand": total_demand - passengers_served,
    }
