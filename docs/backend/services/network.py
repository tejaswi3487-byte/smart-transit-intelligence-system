"""Route network (graph) model for the prototype.

Graph model:
- Nodes  = bus stops.
- Edges  = direct connections between two consecutive stops on a route.
- Edge weight = estimated travel time in minutes.
- Transfers between routes happen at shared stops (interchange stops).

Travel time estimate for a segment:
    travel_minutes = route trip minutes x segment distance / total route distance
    (minimum 2 minutes per segment).
The distance between two stops is the great-circle distance (haversine).

When the same pair of stops is served by more than one route, the connection is
stored once with the fastest estimate and a list of all routes that use it.

The next stage will store these connections in the route_connections table
(see backend/planned_schema.sql) and use the graph for route availability and
travel-time checks during allocation.
"""

import math

EARTH_RADIUS_KM = 6371.0
MIN_SEGMENT_MINUTES = 2


def haversine_km(lat1, lng1, lat2, lng2):
    """Great-circle distance between two points in kilometres."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def route_segments(route, stops_by_id):
    """Return the ordered stop-to-stop segments of one route with travel time."""
    stops = [
        stops_by_id[stop_id]
        for stop_id in route["stopIds"]
        if stop_id in stops_by_id
    ]
    if len(stops) < 2:
        return []

    distances = [
        haversine_km(stops[i]["lat"], stops[i]["lng"], stops[i + 1]["lat"], stops[i + 1]["lng"])
        for i in range(len(stops) - 1)
    ]
    total_distance = sum(distances) or 1.0

    segments = []
    for index, distance in enumerate(distances):
        start = stops[index]
        end = stops[index + 1]
        minutes = max(
            MIN_SEGMENT_MINUTES,
            round(route["tripMinutes"] * distance / total_distance),
        )
        segments.append(
            {
                "routeId": route["id"],
                "fromStopId": start["id"],
                "toStopId": end["id"],
                "fromName": start["name"],
                "toName": end["name"],
                "distanceKm": round(distance, 2),
                "travelMinutes": minutes,
            }
        )
    return segments


def build_network(routes, stops):
    """Build the stop network (nodes + connections) from routes and stops."""
    stops_by_id = {stop["id"]: stop for stop in stops}

    nodes = []
    for stop in stops:
        route_count = sum(1 for route in routes if stop["id"] in route["stopIds"])
        nodes.append(
            {
                "id": stop["id"],
                "name": stop["name"],
                "lat": stop["lat"],
                "lng": stop["lng"],
                "routeCount": route_count,
                "isInterchange": route_count >= 2,
            }
        )

    edges = {}
    for route in routes:
        for segment in route_segments(route, stops_by_id):
            key = tuple(sorted((segment["fromStopId"], segment["toStopId"])))
            if key not in edges:
                edges[key] = {
                    "fromStopId": segment["fromStopId"],
                    "toStopId": segment["toStopId"],
                    "fromName": segment["fromName"],
                    "toName": segment["toName"],
                    "distanceKm": segment["distanceKm"],
                    "travelMinutes": segment["travelMinutes"],
                    "routes": [route["id"]],
                }
            else:
                if route["id"] not in edges[key]["routes"]:
                    edges[key]["routes"].append(route["id"])
                edges[key]["travelMinutes"] = min(
                    edges[key]["travelMinutes"], segment["travelMinutes"]
                )

    connections = sorted(edges.values(), key=lambda item: (item["fromName"], item["toName"]))
    interchange_count = sum(1 for node in nodes if node["isInterchange"])

    return {
        "nodes": nodes,
        "connections": connections,
        "summary": {
            "stops": len(nodes),
            "connections": len(connections),
            "routes": len(routes),
            "interchangeStops": interchange_count,
        },
        "note": (
            "Graph model: nodes are stops, edges are direct stop-to-stop connections "
            "with estimated travel time. Travel time is estimated from route trip time "
            "and stop distance (sample values). Planned table: route_connections."
        ),
    }
