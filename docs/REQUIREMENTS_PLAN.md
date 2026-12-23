# Hackathon Requirements Plan

Problem statement: **Public Transport Demand Forecasting and Dynamic Fleet Allocation Optimizer**

Status: **Part 1, the demand forecasting module, the PuLP fleet allocation optimizer, the
simulated transport network map, the dynamic disruption/what-if simulation module and the
passenger complaint classification module are implemented (synthetic data).**
- Flask backend, SQLite database (10 tables), transport network model and simulated dataset.
- Passenger-demand forecasting: scikit-learn `RandomForestRegressor` trained on `demand_history`,
  saved model, prediction API and connected Demand Forecasting page.
- Bus fleet allocation optimizer: PuLP/CBC integer model per route x time window using model
  forecasts, SQLite fleet/route/bus data and the fixed baseline stored in
  `allocations.current_buses`. The Bus Allocation page loads live backend results.
- Simulated transport network map: React Leaflet + OpenStreetMap page at `/admin/network-map`,
  using `GET /api/network/map` from SQLite. Shows routes, stops, connections, simulated demand,
  disruptions and simulated bus positions along assigned routes.
- Recommendations are planning estimates only. The system does not change real transport
  schedules. The map is a simulated demonstration, not GPS tracking or live traffic.

**Synthetic data warning:** all demand history, predictions and error scores come from simulated
data. Good held-out scores do not show that the model is accurate for real-world public transport.

---

## 1. Implemented database (SQLite)

`schema.sql` creates 10 related tables. `database.py:init_db()` rebuilds an old prototype
database automatically (all old rows were seed data) and fills the new tables with `seed.py`.

| Table | Columns | Rows after seed |
| --- | --- | --- |
| `routes` | route_id, route_name, start_location, end_location, total_distance, estimated_duration, route_category, minimum_required_buses | 12 |
| `bus_stops` | stop_id, stop_name, latitude, longitude, is_accessible | 28 |
| `route_stops` | id, route_id, stop_id, stop_sequence, distance_from_previous_stop, travel_time_from_previous_stop | 58 |
| `route_connections` | connection_id, from_stop_id, to_stop_id, distance, estimated_travel_time, connection_type | 35 |
| `buses` | bus_id, bus_number, capacity, current_status, assigned_route, availability_status | 48 |
| `demand_history` | demand_id, route_id, stop_id, travel_date, day_of_week, time_window, passenger_count, boarding_count, alighting_count, special_event | 4,872 |
| `allocations` | allocation_id, route_id, time_window, current_buses, baseline_buses, recommended_buses, predicted_demand, estimated_capacity, unserved_passengers, estimated_waiting_time, vehicle_utilization | 48 |
| `complaints` | complaint_id, route_id, stop_id, passenger_name*, complaint_text, complaint_category, submission_date, status, predicted_category, prediction_confidence, needs_review, review_reason, category_corrected | 8+ |
| `disruptions` | disruption_id, route_id, disruption_type, severity, duration, status | 4 |
| `scenarios` | scenario_id, scenario_name, available_fleet, demand_change_percentage, affected_route, scenario_results, created | 1 (+1 per run) |

`* passenger_name` is the only extra column, kept for the existing Passenger Portal form.
Priority is derived from the category in the API.

---

## 2. Demand forecasting module (implemented)

Files: `backend/services/demand_model.py`, `backend/scripts/train_demand_model.py`,
saved artifact `backend/models/demand_forest.joblib`.

### Data preparation

- Read `demand_history` from SQLite and aggregate to route x day x time window using
  `SUM(boarding_count)` as demand. 12 routes x 21 days x 4 windows = 1,008 records.
- Clean missing/invalid rows: missing route/date/window, non-numeric or negative demand, unknown
  time windows, duplicates.
- Features:
  - route (one-hot encoding),
  - time window (one-hot: morning, midday/afternoon, evening, night),
  - day of week (number 0-6), weekday/weekend flag,
  - special-event indicator,
  - past demand only: previous day (`lag_1`), previous week (`lag_7`), two weeks before
    (`lag_14`), rolling mean of the previous 7 days, prior mean.
- Previous-demand features use only earlier dates. Test records are not used in training.

### Model development

- `RandomForestRegressor` from scikit-learn: 200 trees, max depth 12, min samples per leaf 2,
  random_state 42.
- Chronological split: earliest 18 days (2026-12-01 to 2026-12-18) = 864 training records;
  last 3 days (2026-12-19 to 2026-12-21) = 144 held-out test records.
- Baseline: historical average demand for the same route and time window, computed on training
  data only.
- Saved model: `backend/models/demand_forest.joblib` (model, feature list, baseline values,
  metrics, per-route errors, actual/predicted/baseline holdout rows).
- Prediction function: `predict_demand(route_id, day_of_week, time_window, special_event)`.
  Unseen routes return status `error` with HTTP 404; invalid day/window/event values return
  HTTP 400.

### Evaluation (held-out synthetic data)

| Metric | RandomForestRegressor | Baseline (route-window average) |
| --- | --- | --- |
| MAE (passengers) | 22.1 | 78.2 |
| RMSE (passengers) | 31.4 | 109.3 |
| MAPE (%) | 5.1 | 19.5 |

- Training records: 864. Test records: 144 (12 routes x 4 windows x 3 days).
- Actual vs predicted vs baseline rows: 144, available from `GET /api/demand/evaluation`
  (`holdout`) and shown in charts and a table on the Demand Forecasting page.
- These scores come from simulated noisy data. They do not prove real-world accuracy.

### API and frontend

- `GET /api/demand/forecast`: predictions for all routes x windows for the next chosen weekday.
  Query parameters: `dayOfWeek`, `specialEvent`, `routeId`, `timeWindow`.
- `GET` or `POST /api/demand/predict`: accepts route ID, day of week, time window and
  special-event flag. Returns predicted passengers, selected route, selected time window and
  prediction status.
- `GET /api/demand/evaluation`: model and baseline metrics, dataset split, per-route errors and
  actual/predicted rows.
- `GET /api/allocation`: includes model predictions for the allocation module
  (`modelForecast` and `modelPredictedDemand` on each row).
- Demand Forecasting page: connected to the API. Shows route filter, time-window filter, day of
  week, special-event toggle, route-wise predictions, morning/afternoon/evening/night demand,
  high-demand routes, actual vs predicted chart, model vs baseline metrics and a single-route
  prediction form. All results are labelled as synthetic.

---

## 3. Bus fleet allocation optimizer (implemented, PuLP)

Files: `backend/services/allocator.py`, `backend/routes/analytics.py`,
`backend/scripts/validate_allocator.py`, `frontend/src/pages/admin/Allocation.jsx`.
Solver: PuLP `PULP_CBC_CMD` (PuLP 2.8.0; PuLP 4.x compiled DLL is blocked by Application Control
on this Windows machine). Requirements pin `pulp>=2.8,<3`.

### Input data (from SQLite and the forecasting module)

- Predicted passenger demand per route and time window: saved RandomForestRegressor
  (`demand_model.get_forecast`), 48 route-window values.
- Available buses: 42 buses with `availability_status = 'Available'` (31 On Route + 11 spare).
- Unavailable buses: 6 buses under maintenance. They are never allocated and reduce the
  available fleet when requested.
- Bus passenger capacity: average seats of available buses in `buses.capacity` = 42 seats;
  can be overridden with `busCapacity` for tests.
- Current fixed allocation (baseline): `allocations.current_buses` per route and window.
- Minimum required buses per route: `routes.minimum_required_buses` (sum 22 per window).
- Route travel time: `routes.estimated_duration` (one-way minutes).
- Round-trip time = 2 x one-way time + 8 min turnaround.
- Time-window duration: `sample_data.SERVICE_WINDOWS`: Morning peak 06:00-09:00 (180 min),
  Afternoon/midday 09:00-16:00 (420 min), Evening peak 16:00-20:00 (240 min), Night
  20:00-23:00 (180 min).
- Trips per bus: round trips = floor(window minutes / round-trip minutes); one-way passenger
  trips per bus = 2 x round trips (out and back).

### Baseline allocation

- Baseline = `allocations.current_buses` from SQLite (morning 31, midday 25, evening 31,
  night 12 bus assignments; 99 total). The optimizer reads and evaluates these values but
  never changes them. `baseline_buses` is left as stored by the seed.
- If baseline rows are missing, the documented initial fixed allocation gives each route its
  `minimum_required_buses` per window, capped by the available fleet. The API reports which
  source was used (`inputs.baselineSource`).

### PuLP model

Decision variables:
- `x[r, w]` integer >= 0: buses assigned to route r in window w (12 routes x 4 windows = 48).
- `unserved[r, w]` continuous >= 0: unserved passengers for route r in window w.
- `shortfall[r, w]` integer >= 0: used only when the available fleet is smaller than the sum of
  route minimums; heavily penalised and reported.

Objective:
- Minimise total unserved passengers + 0.01 x total bus-window assignments (+ 10,000 x
  minimum-service shortfall when the fleet is too small).
- The small bus cost avoids assigning extra buses when demand is already covered. The model does
  not simply divide passengers by bus capacity. It solves an integer program across all route
  and time-window cells and respects differing round-trip times, fleet limits and minimum
  service.

Constraints:
1. Fleet limit per window: sum over routes of `x[r, w]` <= available fleet. Each window has its
   own limit because the same buses can be reused in another window.
2. Unavailable buses are excluded from the available fleet and never allocated.
3. Minimum service: `x[r, w]` >= `minimum_required_buses[r]` when the available fleet covers the
   sum of minimums (22). Otherwise shortfall variables keep the model feasible and the shortfall
   is shown clearly.
4. Capacity: `unserved[r, w]` >= predicted demand - `capacity_per_bus[r, w]` x `x[r, w]`, where
   `capacity_per_bus = one-way trips per bus x seats`. A bus never serves unlimited passengers.
5. `x[r, w]` are non-negative integers (`LpInteger`).
6. `x[r, w]` <= available fleet.

### Performance calculations and formulas

For baseline and optimized allocations, for each route x window:
- Buses assigned: `x[r, w]`.
- Capacity = buses x one-way trips per bus x bus seats.
- Predicted demand = model forecast (optionally scaled by `demandChangePct` for all windows or
  `peakDemandChangePct` for morning and evening).
- Served passengers = min(demand, capacity).
- Estimated unserved passengers = max(0, demand - capacity).
- Vehicle utilization % = served / capacity x 100.
- Service frequency = buses x one-way trips per bus / window hours (one-way trips per hour).
- Headway = round-trip minutes / buses (when buses > 0).
- Estimated passenger waiting time = headway / 2 = round-trip minutes / (2 x buses).

Waiting-time assumptions and caveat:
- Service is assumed regular with evenly spaced buses, and passengers are assumed to arrive at
  random times at stops. Under these assumptions the average wait is half the headway.
- Actual waiting time also depends on passenger arrival patterns (for example timetable-aware
  passengers), traffic, bunching, breakdowns and service reliability. The estimate does not
  include these effects.

Summary metrics: total bus-window assignments, peak buses used, remaining available buses
(available fleet - peak buses used), fleet utilization % (peak buses / available fleet x 100),
total demand, capacity, passengers served, unserved passengers, served %, capacity utilization
% (demand-weighted over rows), average wait (demand-weighted over rows with buses), and the same
breakdown by time window.

### Comparison (default scenario, synthetic data)

Forecast: Tuesday 22 Dec 2026, normal day, 25,352 predicted passengers, 42 available buses,
42 seats per bus. Baseline = fixed current allocation from SQLite.

| Metric | Baseline | Optimized | Change |
| --- | --- | --- | --- |
| Bus-window assignments | 99 | 135 | +36 |
| Peak buses used | 31 | 42 | +11 |
| Remaining available buses | 11 | 0 | -11 |
| Morning peak buses | 31 | 42 | +11 |
| Afternoon (midday) buses | 25 | 27 | +2 |
| Evening peak buses | 31 | 42 | +11 |
| Night buses | 12 | 24 | +12 |
| Total capacity (passenger trips) | 20,244 | 24,780 | +4,536 |
| Passengers served | 17,379 | 21,905 | +4,526 |
| Unserved passengers | 7,973 | 3,447 | -4,526 |
| Served share of demand | 68.6% | 86.4% | +17.8 pts |
| Capacity utilization | 85.8% | 88.4% | +2.6 pts |
| Estimated average wait | 21.3 min | 17.1 min | -4.2 min |

- All 12 routes have at least one changed time window; 30 of 48 route-window cells change.
- Unmet demand is still present: 3,447 passengers (13.6% of predicted demand) cannot be served
  even after optimization, because the available fleet capacity is not enough. The API returns
  this value and the Bus Allocation page shows a clear warning.
- Each route has an explanation that lists the changed windows, buses added/removed and the
  change in unserved demand.
- Optimized recommendation columns stored by the default GET call:
  `allocations.recommended_buses`, `predicted_demand`, `estimated_capacity`,
  `unserved_passengers`, `estimated_waiting_time`, `vehicle_utilization`. Baseline
  `current_buses` is never changed.

### Validation results

Command: `cd backend && .venv/Scripts/python.exe scripts/validate_allocator.py`
(exit code 0; all assertions passed). Checks: fleet limit per window, non-negative integer
buses, capacity/unserved consistency, minimum-service rule where feasible, unavailable buses
excluded, baseline unchanged and baseline stability after persisting recommendations.

| Scenario | Available buses | Predicted demand | Baseline unserved | Optimized unserved | Remaining unmet share | Min-service shortfall | Estimated wait (base -> opt) | Capacity utilization (base -> opt) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Normal demand | 42 | 25,352 | 7,973 | 3,447 | 13.6% | 0 | 21.3 -> 17.1 min | 85.8% -> 88.4% |
| High peak-hour demand (+30% morning/evening) | 42 | 30,206 | 12,674 | 7,482 | 24.8% | 0 | 20.7 -> 17.4 min | 86.6% -> 89.6% |
| Reduced fleet availability | 24 | 25,352 | 7,973 | 8,844 | 34.9% | 0 | 21.3 -> 23.7 min | 85.8% -> 88.9% |
| Fleet below minimum service | 18 | 25,352 | 7,973 | 11,976 | 47.2% | 16 bus assignments | 21.3 -> 29.8 min | 85.8% -> 94.2% |
| Unavailable buses (12 of 48 unavailable) | 36 | 25,352 | 7,973 | 4,959 | 19.6% | 0 | 21.3 -> 18.6 min | 85.8% -> 87.6% |
| Smaller buses (30 seats) | 42 | 25,352 | 11,921 | 6,345 | 25.0% | 0 | 21.3 -> 16.7 min | 92.9% -> 91.6% |
| Larger buses (55 seats) | 42 | 25,352 | 4,934 | 1,398 | 5.5% | 0 | 21.3 -> 17.4 min | 77.0% -> 77.2% |

Notes:
- In reduced-fleet scenarios, the baseline stays the fixed current allocation (peak 31 buses)
  and can exceed the scenario fleet. It is shown for comparison only; the optimized plan always
  respects the scenario available fleet and never allocates unavailable buses.
- When the fleet is below the minimum service requirement (for example 18 buses versus 22
  required), the model still returns the best feasible plan, reports the minimum-service
  shortfall and shows unmet demand.

### API and frontend

- `GET` or `POST /api/allocation`: runs the optimizer on live backend data and returns
  `inputs`, `optimizer`, `baseline`, `optimized`, `comparison`, `rows` (48 route-window rows
  with `baseline`, `optimized`, `difference`, `reason`, `modelPredictedDemand`),
  `explanations` (one per route), `assumptions`, `constraints`, `note` and `modelForecast`.
  Optional inputs: `dayOfWeek`, `specialEvent`, `availableFleet`, `unavailableBuses`,
  `demandChangePct`, `peakDemandChangePct`, `busCapacity`. Default GET with no inputs stores
  recommended values in SQLite; scenario calls do not overwrite stored values.
- `GET` or `POST /api/allocation/optimize`: scenario run; never saves results.
- Invalid inputs return HTTP 400 with a short error message. Solver failure returns HTTP 500.
- Bus Allocation page (`frontend/src/pages/admin/Allocation.jsx`): connected to
  `GET /api/allocation`. Shows KPI cards (total fleet usage, remaining available buses,
  capacity utilization, unserved passengers), a baseline vs optimized comparison card, fleet
  usage by window, buses and unserved-passenger comparison charts, route-level comparison chart
  with window selector, route-by-time allocation table (baseline -> recommended with change),
  detailed route x window performance table, explanations per route, allocation map and
  solver assumptions/constraints. Recalculate button reruns the optimizer. All results are
  labelled as synthetic planning estimates and the page states that real schedules are not
  changed.

---

## 4. Simulated transport network map (implemented, React Leaflet)

Files: `backend/services/network_map.py`, `backend/routes/transit.py` endpoint
`GET /api/network/map`, `frontend/src/components/NetworkMapView.jsx`,
`frontend/src/pages/admin/NetworkMap.jsx`, route `/admin/network-map` (new admin sidebar item
"Simulated Network Map").

### Data and map content

- Transport network: 12 routes from SQLite (6 Trunk + 6 Feeder; all routes displayed, not only
the 6 trunk routes), 28 bus stops with real SQLite `bus_stops` coordinates (lat/lng) in the Pune
demonstration area, and 35 stop-to-stop connections from `route_connections` (26 direct, 9
shared). Each route has its own colour and a path that follows the ordered stop sequence in
`route_stops`. Route names and stop names show in tooltips, popups and the detail cards.
- Simulated demand: stop demand uses `demand_history` sums over 21 days. Average daily
boardings >= 1,200 is classified as high demand (8 stops, orange markers); below 1,200 is
normal demand (20 stops, green markers). Viewing a stop shows stop name, routes serving it,
route connections (neighbour stop, travel time, distance, route IDs), estimated daily boardings,
daily alightings, totals and sample days.
- Disruptions: records come from SQLite `disruptions` (4 records; D-001 R-103 Road closure is
active). Stops on the active disrupted route use red markers and the route path gets a red
dashed overlay. Affected routes are the disrupted route plus all routes that share any stop
with it (computed for every route as `disruptionImpact`). Admin can activate a simulated
disruption for any route and type/severity in the browser (local demo, not saved) and see the
affected routes, disrupted stop count and simulated buses assigned to affected routes. The
"Show on map" button loads any SQLite disruption record as the local active disruption.
- Simulated buses: 48 SQLite bus rows = 42 available (31 On Route + 11 spare) and 6 under
maintenance (never shown on routes). For each time window and plan, available buses are
assigned deterministically to routes according to the stored allocation. Existing On Route
buses stay on their database route while it still needs them; spare buses then fill deficits,
followed by released buses in `bus_id` order. No bus is counted on two routes in one window,
and unassigned available buses remain spare (not drawn on routes). Each displayed bus has bus
number, capacity, database status, assigned route, baseline route and allocation status.
- Movement: bus positions are calculated in the browser along the ordered stop polyline of
the assigned route (`phase`, `direction`, `speedPerSecond` from the backend). Buses never leave
their route path. Buttons pause/play movement and reset positions. The page is clearly labelled
as a simulated demonstration; it does not use GPS, real bus locations or live traffic.

### Allocation display and optimizer refresh

- The page displays a route-by-time allocation matrix (route x 4 windows, baseline →
recommended with difference badges and coloured cells) and a simulated-bus table with
allocation status and changed-allocation badges.
- "Run optimizer & refresh map" calls `GET /api/allocation` to recalculate and save the PuLP
recommendations, then reloads `GET /api/network/map`. The route-by-time table, route bus counts
and simulated buses update. Baseline / recommended toggle shows simulated buses for the
baseline plan (`allocations.current_buses`) or the recommended plan
(`allocations.recommended_buses`) for the selected time window.
- Updated allocation is visually distinguished: routes with a changed allocation have an amber
halo, new/reassigned buses have an amber marker ring and an "Updated allocation" badge, and
differences from baseline appear as +/− badges and highlighted cells.

### Admin interaction

- Select a route from the route list, by clicking a route line or by clicking a simulated bus.
- Route detail shows ordered stops, one-way travel time, round-trip time (2 x one-way + 8 min),
predicted demand for the selected window and route daily total, allocated buses (recommended
vs baseline and minimum requirement), capacity utilization, unserved passengers, estimated
waiting time (half-headway estimate) and simulated bus count.
- Time window selector (Morning peak, Afternoon/midday, Evening peak, Night) updates route
demand, allocation numbers, simulated buses and route-by-time highlight.
- Map legend covers bus stops, normal-demand stops, high-demand stops, simulated buses,
disrupted routes/areas, route connections, bus route paths and all route colours.

### Verification done

- `GET /api/network/map` returns HTTP 200 with 12 routes, 28 stops, 35 connections, 42 morning
optimized buses; unknown window returns HTTP 400.
- Frontend production build passed.
- Browser DOM checks on `/admin/network-map`: 42 bus icons (morning recommended), 28 stop
markers, 35 connection lines, 12 route paths; bus positions changed over time (movement works).
Route selection, stop marker click/popup and sidebar stop details, simulated disruption
activation (R-108: 4 stops, 5 affected routes, 20 simulated buses), baseline/recommended toggle
(morning 31/42, midday 25/27), window change and "Run optimizer & refresh map" (HTTP 200 for
`/api/allocation` and `/api/network/map`) all worked without page errors.

---

## 5. Requirement-by-requirement status

| # | Requirement | Status |
| --- | --- | --- |
| 1 | Historical or simulated route-level demand | **Done (data):** `demand_history`, 4,872 stop-level rows with boardings, alightings, day of week, special events. |
| 2 | Forecast demand for time windows | **Done:** RandomForestRegressor predicts each route x time window; API and Demand page connected; saved model. |
| 3 | Routes and connections as a graph or network | **Done:** `route_stops`, `route_connections` (35 edges: 26 direct, 9 shared); `GET /api/network`; simulated network map shows route paths, 28 stop markers and stop connections on OpenStreetMap. |
| 4 | Limited fleet with capacity and operational constraints | **Done:** PuLP/CBC integer model with fleet limit, unavailable buses excluded, minimum service, bus capacity, round-trip based trips per bus and integer buses. Validation covers reduced fleet, unavailable buses and different bus capacities. |
| 5 | Optimized vs baseline allocation | **Done:** fixed baseline `allocations.current_buses` compared with PuLP optimized allocation on the same forecast; baseline never changed. |
| 6 | Waiting time and vehicle utilisation before and after | **Done:** half-headway wait estimate and capacity/fleet utilization calculated for both plans; default scenario 21.3 -> 17.1 min wait and 85.8% -> 88.4% capacity utilization. Assumptions and caveats documented. |
| 7 | Change fleet size, peak-hour demand or route disruptions and recompute | **Done:** the Scenario Simulation pages run the saved forecast and PuLP optimizer with fleet size, unavailable buses, demand changes, peak-hour demand changes, travel-time delays, route/connection closure, bus breakdown, special events and extra buses. Results are compared with original conditions and stored separately. The network map can highlight affected routes, stops and connections from a saved scenario. |
| 8 | Forecast error on held-out data; route-by-time table and map | **Done:** held-out MAE/RMSE/MAPE, model vs baseline, actual vs predicted chart and table; live route-by-time tables; coloured Allocation map and full interactive simulated network map with routes, stops, connections, demand, disruptions and simulated buses. |
| 9 | Passenger complaint submission and AI classification | **Done:** passenger form submits to SQLite; TF-IDF + Logistic Regression classifies text into six categories; confidence and manual-review flag are stored; admin can filter by route, category and status, see common categories, update status and manually correct category. |

### Metric definitions

- Capacity utilization = served passengers / capacity x 100 (demand-weighted summary across
  route-window rows). Fleet utilization = buses in the busiest window / available fleet x 100.
- Expected average wait = demand-weighted average of `roundTripMinutes / (2 x buses)` over rows
  with buses. This is half the headway under regular service and random passenger arrivals.
  Actual wait depends on arrival patterns, traffic, bunching and reliability.
- Passengers served = sum of min(predicted demand, buses x one-way trips per bus x seats).
- Forecast error: MAE, RMSE and MAPE on the 3 held-out days.

---

## 6. Network model

- Node = bus stop (`bus_stops`). Edge = direct connection between two stops on a route
  (`route_connections`).
- `route_stops`: stop order, distance from previous stop (haversine great-circle distance),
  travel time from previous stop (route duration split by distance, minimum 2 minutes).
- `route_connections`: same stop pair merged across routes, fastest travel time kept,
  connection_type `direct` (one route) or `shared` (several routes). Summary: 28 stops,
  35 connections, 16 interchange stops.
- `GET /api/network` returns nodes, connections and summary.

---

## 7. Dataset details

- Routes: 12 (6 Trunk, 6 Feeder), 28 stops, 3 stops not accessible (no shelter in sample data).
- Fleet: 48 buses = 31 On Route + 11 Available (spare) + 6 Maintenance. Ready fleet = 42.
- History: 2026-12-01 to 2026-12-21 (21 days). Weekday factors, route/window noise from a fixed
  seed (2026). Special events on 2026-12-05 and 2026-12-11 only (training period).
- `demand_history` stores stop-level rows. Route-window-day totals for the model use
  `SUM(boarding_count)`.
- Scenarios: one seeded sample scenario; every simulator or what-if request inserts a new row.
- `backend/data/demand_history_sample.csv` remains a route-level export; the app reads
  `demand_history` from SQLite.

---

## 8. Upcoming development stages

1. ~~Database tables, network model and simulated dataset.~~ Done.
2. ~~Demand forecasting module (RandomForestRegressor, API, Demand page).~~ Done.
3. ~~PuLP allocation optimizer, baseline comparison, connected Allocation page and validation.~~ Done.
4. ~~Simulated transport network map (React Leaflet, OpenStreetMap, SQLite data, simulated buses, demand/disruption markers, allocation refresh).~~ Done.
5. ~~Dynamic disruption and what-if simulation module (forecast + PuLP optimizer, scenario storage, affected routes/stops/connections, map highlight).~~ Done.
6. ~~Passenger complaint submission and AI classification module (TF-IDF + Logistic Regression, SQLite storage, admin review and manual correction).~~ Done.
7. **Other pages:** replace remaining sample dashboard values with live API data where useful.
7. **Access:** add login for admins and passengers.

## 9. Still not implemented (on purpose)

- Passenger complaints are classified by a model trained on simulated text. Predictions are not verified incidents and low-confidence predictions are marked for manual review.
- Simulator and What-if pages are connected to the optimizer through the scenario simulation module.
- The system does not change real transport schedules or dispatch buses.
- No real-world transport data, live GPS, sensors or SMS integration.
