"""Passenger demand forecasting with scikit-learn RandomForestRegressor.

Data source: SQLite demand_history table (simulated stop-level demand).
Pipeline:
1. Read demand_history from SQLite and aggregate to route x day x time window
   (passenger demand = SUM(boarding_count)).
2. Clean missing and invalid rows (bad dates, negative/non-numeric demand,
   unknown time windows, duplicates).
3. Build features: route (one-hot), time window (one-hot: morning, midday
   (afternoon), evening, night), day of week, weekday/weekend flag, special-event
   indicator, and previous-demand features (lag_1, lag_7, lag_14, rolling_mean_7,
   prior_mean). All previous-demand features use only earlier dates.
4. Chronological split: earliest 18 days for training, last 3 days held out.
   Test records never enter training.
5. Train RandomForestRegressor and compare with a baseline: historical average
   demand for the same route and time window (training data only).
6. Save the trained model and evaluation data to backend/models/demand_forest.joblib.

IMPORTANT: All data is synthetic/simulated. Good scores on this dataset do not
show that the model is accurate for real-world public transport.
"""

from datetime import date, datetime, timedelta
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor

from database import get_connection
from sample_data import SERVICE_WINDOWS

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_DIR = BASE_DIR / "models"
MODEL_PATH = MODEL_DIR / "demand_forest.joblib"

MODEL_NAME = "RandomForestRegressor"
MODEL_PARAMS = {
    "n_estimators": 200,
    "max_depth": 12,
    "min_samples_leaf": 2,
    "random_state": 42,
    "n_jobs": 1,
}
TEST_DAY_COUNT = 3
WINDOW_IDS = [window["id"] for window in SERVICE_WINDOWS]
# The app has four service windows. "midday" is the afternoon window.
WINDOW_LABELS = {
    "morning": "Morning peak",
    "midday": "Afternoon (midday)",
    "evening": "Evening peak",
    "night": "Night",
}
TIME_WINDOW_ALIASES = {
    "morning": "morning",
    "am": "morning",
    "midday": "midday",
    "afternoon": "midday",
    "evening": "evening",
    "night": "night",
}
DAY_NAMES = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
]
NUMERIC_FEATURES = [
    "day_of_week_num",
    "is_weekend",
    "is_special_event",
    "lag_1",
    "lag_7",
    "lag_14",
    "rolling_mean_7",
    "prior_mean",
]
BASELINE_METHOD = (
    "Historical average demand per route and time window (training data only)"
)
EVALUATION_NOTE = (
    "Synthetic-data result. The RandomForestRegressor was trained and tested on "
    "simulated Pune sample demand stored in SQLite (1-21 Dec 2026). Good error "
    "scores on this simulated dataset do not show that the model is accurate "
    "for real-world public transport."
)
FORECAST_NOTE = (
    "Synthetic-data forecast. The prediction comes from the saved "
    "RandomForestRegressor trained on simulated demand history (1-18 Dec 2026). "
    "It is not a real-world transport forecast."
)

_MODEL_CACHE = {"bundle": None, "mtime": None}


# ---------------------------------------------------------------------------
# Data preparation
# ---------------------------------------------------------------------------

def _load_history_frame(connection=None):
    """Read demand_history from SQLite and aggregate to route x day x window."""
    own_connection = connection is None
    conn = connection or get_connection()
    try:
        rows = conn.execute(
            """
            SELECT route_id, travel_date, time_window,
                   SUM(boarding_count) AS passengers,
                   MAX(
                       CASE
                           WHEN special_event IS NOT NULL
                                AND TRIM(special_event) != '' THEN 1
                           ELSE 0
                       END
                   ) AS is_special_event,
                   MAX(special_event) AS special_event_name
            FROM demand_history
            GROUP BY route_id, travel_date, time_window
            ORDER BY travel_date, route_id, time_window
            """
        ).fetchall()
        stop_rows = conn.execute(
            "SELECT COUNT(*) FROM demand_history"
        ).fetchone()[0]
        route_rows = conn.execute(
            "SELECT route_id, route_name FROM routes ORDER BY route_id"
        ).fetchall()
    finally:
        if own_connection:
            conn.close()

    columns = [
        "route_id",
        "travel_date",
        "time_window",
        "passengers",
        "is_special_event",
        "special_event_name",
    ]
    if rows:
        frame = pd.DataFrame([tuple(row) for row in rows], columns=columns)
    else:
        frame = pd.DataFrame(columns=columns)
    route_names = {row["route_id"]: row["route_name"] for row in route_rows}
    return frame, stop_rows, route_names


def clean_history(frame):
    """Remove missing/invalid records and add calendar fields."""
    if frame is None or frame.empty:
        return pd.DataFrame(
            columns=[
                "route_id",
                "travel_date",
                "time_window",
                "passengers",
                "is_special_event",
                "special_event_name",
                "day_of_week",
                "day_of_week_num",
                "is_weekend",
            ]
        )

    cleaned = frame.copy()
    cleaned = cleaned.dropna(subset=["route_id", "travel_date", "time_window"])
    cleaned["route_id"] = cleaned["route_id"].astype(str).str.strip()
    cleaned["time_window"] = (
        cleaned["time_window"].astype(str).str.strip().str.lower()
    )
    cleaned["travel_date"] = pd.to_datetime(
        cleaned["travel_date"], errors="coerce"
    ).dt.normalize()
    cleaned = cleaned.dropna(subset=["travel_date"])

    cleaned["passengers"] = pd.to_numeric(cleaned["passengers"], errors="coerce")
    cleaned = cleaned.dropna(subset=["passengers"])
    cleaned = cleaned[cleaned["passengers"] >= 0]

    # Keep only defined service windows and routes.
    cleaned = cleaned[cleaned["time_window"].isin(WINDOW_IDS)]
    cleaned = cleaned[cleaned["route_id"] != ""]
    cleaned = cleaned.drop_duplicates(
        subset=["route_id", "travel_date", "time_window"], keep="last"
    )

    cleaned["passengers"] = cleaned["passengers"].astype(float)
    cleaned["is_special_event"] = (
        pd.to_numeric(cleaned["is_special_event"], errors="coerce")
        .fillna(0)
        .clip(0, 1)
        .astype(int)
    )
    cleaned["special_event_name"] = (
        cleaned["special_event_name"].fillna("").astype(str)
    )

    day_num = cleaned["travel_date"].dt.dayofweek
    cleaned["day_of_week_num"] = day_num.astype(int)
    cleaned["day_of_week"] = cleaned["travel_date"].dt.day_name()
    cleaned["is_weekend"] = (day_num >= 5).astype(int)

    return cleaned.sort_values(
        ["route_id", "time_window", "travel_date"]
    ).reset_index(drop=True)


def _feature_columns(known_routes, known_windows):
    return (
        [f"route_{route_id}" for route_id in known_routes]
        + [f"window_{window_id}" for window_id in known_windows]
        + NUMERIC_FEATURES
    )


def _build_feature_frame(history, known_routes, known_windows):
    """Add previous-demand features (past dates only) and one-hot encodings."""
    frame = history.sort_values(
        ["route_id", "time_window", "travel_date"]
    ).reset_index(drop=True).copy()

    grouped = frame.groupby(["route_id", "time_window"], sort=False)["passengers"]
    frame["lag_1"] = grouped.shift(1)
    frame["lag_7"] = grouped.shift(7)
    frame["lag_14"] = grouped.shift(14)
    frame["rolling_mean_7"] = frame.groupby(["route_id", "time_window"], sort=False)[
        "passengers"
    ].transform(lambda values: values.shift(1).rolling(7, min_periods=1).mean())
    frame["prior_mean"] = frame.groupby(["route_id", "time_window"], sort=False)[
        "passengers"
    ].transform(lambda values: values.shift(1).expanding().mean())

    # Early rows have no earlier demand. Fill from earlier-row mean, then 0.
    fallback = frame["prior_mean"].fillna(0.0)
    for column in ["lag_1", "lag_7", "lag_14", "rolling_mean_7"]:
        frame[column] = frame[column].fillna(fallback).fillna(0.0)
    frame["prior_mean"] = fallback

    for route_id in known_routes:
        frame[f"route_{route_id}"] = (frame["route_id"] == route_id).astype(int)
    for window_id in known_windows:
        frame[f"window_{window_id}"] = (frame["time_window"] == window_id).astype(int)

    return frame


# ---------------------------------------------------------------------------
# Training and evaluation
# ---------------------------------------------------------------------------

def _metrics(actual, predicted):
    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)
    if actual.size == 0:
        return {"mae": 0.0, "rmse": 0.0, "mapePct": 0.0, "evaluatedRows": 0}
    error = actual - predicted
    mae = float(np.mean(np.abs(error)))
    rmse = float(np.sqrt(np.mean(error ** 2)))
    positive = actual > 0
    mape = (
        float(np.mean(np.abs(error[positive]) / actual[positive]) * 100)
        if positive.any()
        else 0.0
    )
    return {
        "mae": round(mae, 1),
        "rmse": round(rmse, 1),
        "mapePct": round(mape, 1),
        "evaluatedRows": int(actual.size),
    }


def _window_metadata(known_windows):
    by_id = {window["id"]: window for window in SERVICE_WINDOWS}
    result = []
    for window_id in known_windows:
        window = by_id[window_id]
        result.append(
            {
                "id": window_id,
                "label": WINDOW_LABELS.get(window_id, window["label"]),
                "start": window["start"],
                "end": window["end"],
            }
        )
    return result


def train_and_save():
    """Train the Random Forest model, evaluate it and save the artifact."""
    raw_frame, stop_rows, route_names = _load_history_frame()
    history = clean_history(raw_frame)
    if history.empty:
        raise RuntimeError(
            "No valid demand_history rows found. Run the backend seed first."
        )

    known_routes = sorted(history["route_id"].unique().tolist())
    known_windows = [window_id for window_id in WINDOW_IDS]
    feature_columns = _feature_columns(known_routes, known_windows)
    features = _build_feature_frame(history, known_routes, known_windows)

    # Chronological split: earliest 18 days train, last 3 days held out.
    all_dates = sorted(features["travel_date"].unique())
    test_dates = all_dates[-TEST_DAY_COUNT:]
    test_start = test_dates[0]
    train_mask = features["travel_date"] < test_start
    train_frame = features[train_mask].copy()
    test_frame = features[~train_mask].copy()

    model = RandomForestRegressor(**MODEL_PARAMS)
    model.fit(
        train_frame[feature_columns].to_numpy(dtype=float),
        train_frame["passengers"].to_numpy(dtype=float),
    )

    # Baseline: historical average demand for the same route and window.
    baseline_lookup = train_frame.groupby(["route_id", "time_window"])[
        "passengers"
    ].mean()
    overall_mean = float(train_frame["passengers"].mean())
    baseline_values = np.array(
        [
            float(baseline_lookup.get((route_id, window_id), overall_mean))
            for route_id, window_id in zip(
                test_frame["route_id"], test_frame["time_window"]
            )
        ]
    )

    raw_prediction = model.predict(
        test_frame[feature_columns].to_numpy(dtype=float)
    )
    model_prediction = np.clip(np.rint(raw_prediction), 0, None).astype(int)
    baseline_prediction = np.clip(np.rint(baseline_values), 0, None).astype(int)
    actual = test_frame["passengers"].to_numpy(dtype=float)

    model_metrics = _metrics(actual, model_prediction)
    baseline_metrics = _metrics(actual, baseline_prediction)

    holdout = []
    for index, row in enumerate(test_frame.itertuples(index=False)):
        holdout.append(
            {
                "route": row.route_id,
                "routeName": route_names.get(row.route_id, row.route_id),
                "date": row.travel_date.date().isoformat(),
                "dayOfWeek": row.day_of_week,
                "timeWindow": row.time_window,
                "specialEvent": bool(row.is_special_event),
                "actual": int(round(row.passengers)),
                "predicted": int(model_prediction[index]),
                "baseline": int(baseline_prediction[index]),
            }
        )

    by_route = []
    for route_id in sorted(test_frame["route_id"].unique()):
        route_mask = (test_frame["route_id"] == route_id).to_numpy()
        route_model = _metrics(actual[route_mask], model_prediction[route_mask])
        route_baseline = _metrics(
            actual[route_mask], baseline_prediction[route_mask]
        )
        by_route.append(
            {
                "route": route_id,
                "routeName": route_names.get(route_id, route_id),
                "rows": route_model["evaluatedRows"],
                "mae": route_model["mae"],
                "rmse": route_model["rmse"],
                "mapePct": route_model["mapePct"],
                "baselineMae": route_baseline["mae"],
                "baselineRmse": route_baseline["rmse"],
            }
        )

    calendar_dates = [pd.Timestamp(day).date().isoformat() for day in all_dates]
    train_dates = sorted(
        pd.Timestamp(day).date().isoformat()
        for day in train_frame["travel_date"].unique()
    )
    test_date_strings = [pd.Timestamp(day).date().isoformat() for day in test_dates]
    dataset = {
        "rows": int(len(features)),
        "trainRows": int(len(train_frame)),
        "testRows": int(len(test_frame)),
        "routes": int(features["route_id"].nunique()),
        "windows": known_windows,
        "startDate": calendar_dates[0],
        "endDate": calendar_dates[-1],
        "trainDays": len(train_dates),
        "testDays": len(test_date_strings),
        "trainStart": train_dates[0],
        "trainEnd": train_dates[-1],
        "testStart": test_date_strings[0],
        "testEnd": test_date_strings[-1],
        "testDates": test_date_strings,
        "stopLevelRows": int(stop_rows),
        "splitMethod": (
            "Chronological: earliest 18 days train, last 3 days held out "
            "(no future rows in training)"
        ),
        "syntheticData": True,
    }

    bundle = {
        "model": model,
        "model_name": MODEL_NAME,
        "model_params": dict(MODEL_PARAMS),
        "feature_columns": feature_columns,
        "known_routes": known_routes,
        "known_windows": known_windows,
        "window_metadata": _window_metadata(known_windows),
        "route_names": route_names,
        "route_window_baseline": {
            f"{route_id}|{window_id}": float(value)
            for (route_id, window_id), value in baseline_lookup.items()
        },
        "trained_at": datetime.now().isoformat(timespec="seconds"),
        "dataset": dataset,
        "model_metrics": model_metrics,
        "baseline_metrics": baseline_metrics,
        "by_route": by_route,
        "holdout": holdout,
        "baseline_method": BASELINE_METHOD,
        "evaluation_note": EVALUATION_NOTE,
        "forecast_note": FORECAST_NOTE,
        "synthetic_data": True,
    }

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, MODEL_PATH)
    _MODEL_CACHE["bundle"] = bundle
    _MODEL_CACHE["mtime"] = MODEL_PATH.stat().st_mtime
    return bundle


def ensure_model(force_retrain=False):
    """Load the saved model artifact, or train and save it if it is missing."""
    if force_retrain or not MODEL_PATH.exists():
        return train_and_save()
    mtime = MODEL_PATH.stat().st_mtime
    if _MODEL_CACHE["bundle"] is None or _MODEL_CACHE["mtime"] != mtime:
        _MODEL_CACHE["bundle"] = joblib.load(MODEL_PATH)
        _MODEL_CACHE["mtime"] = mtime
    return _MODEL_CACHE["bundle"]


def get_evaluation():
    """Held-out evaluation of the saved model and the baseline."""
    bundle = ensure_model()
    return {
        "available": True,
        "model": bundle["model_name"],
        "modelStatus": "trained",
        "syntheticData": True,
        "trainedAt": bundle["trained_at"],
        "baselineMethod": bundle["baseline_method"],
        "dataset": bundle["dataset"],
        "metrics": bundle["model_metrics"],
        "modelMetrics": bundle["model_metrics"],
        "baselineMetrics": bundle["baseline_metrics"],
        "byRoute": bundle["by_route"],
        "holdout": bundle["holdout"],
        "note": bundle["evaluation_note"],
    }


# ---------------------------------------------------------------------------
# Input parsing and prediction
# ---------------------------------------------------------------------------

def parse_day_of_week(value):
    """Return weekday index (Monday = 0) or None when value is missing."""
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, bool):
        raise ValueError(
            "dayOfWeek must be a weekday name (Monday to Sunday) or a number 0-6."
        )
    if isinstance(value, (int, np.integer)):
        index = int(value)
        if 0 <= index <= 6:
            return index
        raise ValueError(
            "dayOfWeek must be a weekday name (Monday to Sunday) or a number 0-6."
        )
    text = str(value).strip().lower()
    if text.isdigit():
        index = int(text)
        if 0 <= index <= 6:
            return index
        raise ValueError(
            "dayOfWeek must be a weekday name (Monday to Sunday) or a number 0-6."
        )
    for index, name in enumerate(DAY_NAMES):
        if text == name.lower() or text == name[:3].lower():
            return index
    raise ValueError(
        "dayOfWeek is not valid. Use a weekday name like Monday or a number 0-6."
    )


def parse_time_window(value):
    """Return a canonical time window id or None when value is missing."""
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    text = str(value).strip().lower()
    if text in TIME_WINDOW_ALIASES:
        return TIME_WINDOW_ALIASES[text]
    for window in SERVICE_WINDOWS:
        if text in (window["id"], window["label"].lower()):
            return window["id"]
    valid = ", ".join(WINDOW_IDS)
    raise ValueError(f"timeWindow is not valid. Use one of: {valid}.")


def parse_special_event(value):
    """Return True/False for the special-event indicator."""
    if value is None:
        return False
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, np.integer)):
        if int(value) in (0, 1):
            return bool(value)
        raise ValueError("specialEvent must be true or false.")
    text = str(value).strip().lower()
    if text in ("", "false", "0", "no", "none"):
        return False
    if text in ("true", "1", "yes"):
        return True
    raise ValueError("specialEvent must be true or false.")


def _resolve_route(bundle, route_id):
    if route_id is None or not str(route_id).strip():
        return None
    wanted = str(route_id).strip()
    for known in bundle["known_routes"]:
        if known.lower() == wanted.lower():
            return known
    return None


def _target_date(max_date, weekday_index):
    """Next calendar date after the latest history date for the weekday."""
    if weekday_index is None:
        return max_date + timedelta(days=1)
    days_ahead = (weekday_index - max_date.weekday() - 1) % 7 + 1
    return max_date + timedelta(days=days_ahead)


def _prediction_feature_values(history, route_id, window_id, target_date):
    """Past-only demand values for one route/window before the target date."""
    cutoff = pd.Timestamp(target_date)
    series = history[
        (history["route_id"] == route_id)
        & (history["time_window"] == window_id)
        & (history["travel_date"] < cutoff)
    ].sort_values("travel_date")
    values = series["passengers"].astype(float).tolist()
    by_date = {
        day.date(): float(value)
        for day, value in zip(series["travel_date"], series["passengers"])
    }

    def value_on(day):
        return by_date.get(day)

    lag_1 = value_on(target_date - timedelta(days=1))
    if lag_1 is None:
        lag_1 = values[-1] if values else 0.0
    lag_7 = value_on(target_date - timedelta(days=7))
    if lag_7 is None:
        lag_7 = lag_1
    lag_14 = value_on(target_date - timedelta(days=14))
    if lag_14 is None:
        lag_14 = lag_7
    return {
        "lag_1": float(lag_1),
        "lag_7": float(lag_7),
        "lag_14": float(lag_14),
        "rolling_mean_7": float(np.mean(values[-7:])) if values else 0.0,
        "prior_mean": float(np.mean(values)) if values else 0.0,
    }


def _predict_one(bundle, route_id, window_id, weekday_index, special_event, feature_values):
    feature_columns = bundle["feature_columns"]
    row = {column: 0.0 for column in feature_columns}
    row[f"route_{route_id}"] = 1.0
    row[f"window_{window_id}"] = 1.0
    row["day_of_week_num"] = float(weekday_index)
    row["is_weekend"] = 1.0 if weekday_index >= 5 else 0.0
    row["is_special_event"] = 1.0 if special_event else 0.0
    row.update({key: float(value) for key, value in feature_values.items()})
    features = pd.DataFrame([[row[column] for column in feature_columns]], columns=feature_columns)
    prediction = bundle["model"].predict(features.to_numpy(dtype=float))[0]
    return max(0, int(round(float(prediction))))


def _window_label(window_id):
    return WINDOW_LABELS.get(window_id, window_id)


def predict_demand(
    route_id,
    day_of_week=None,
    time_window=None,
    special_event=False,
    predict_date=None,
):
    """Predict passenger demand for one route, weekday and time window.

    Returns a dict with status "ok" or "error" (and httpStatus for the API).
    Handles unseen routes and invalid inputs without raising.
    """
    bundle = ensure_model()

    if route_id is None or not str(route_id).strip():
        return {
            "status": "error",
            "predictionStatus": "error",
            "error": "routeId is required.",
            "httpStatus": 400,
        }
    canonical_route = _resolve_route(bundle, route_id)
    if canonical_route is None:
        return {
            "status": "error",
            "predictionStatus": "error",
            "error": (
                f"Unknown route '{route_id}'. This route is not in the training data. "
                f"Known routes: {', '.join(bundle['known_routes'])}."
            ),
            "routeId": str(route_id),
            "httpStatus": 404,
        }

    try:
        weekday_index = parse_day_of_week(day_of_week)
        window_id = parse_time_window(time_window)
        is_special = parse_special_event(special_event)
    except ValueError as error:
        return {
            "status": "error",
            "predictionStatus": "error",
            "error": str(error),
            "httpStatus": 400,
        }
    if window_id is None:
        return {
            "status": "error",
            "predictionStatus": "error",
            "error": f"timeWindow is required. Use one of: {', '.join(WINDOW_IDS)}.",
            "httpStatus": 400,
        }

    parsed_date = None
    if predict_date is not None and str(predict_date).strip():
        try:
            parsed_date = date.fromisoformat(str(predict_date).strip())
        except ValueError:
            return {
                "status": "error",
                "predictionStatus": "error",
                "error": "date must be in YYYY-MM-DD format.",
                "httpStatus": 400,
            }

    history, _, _ = _load_history_frame()
    history = clean_history(history)
    max_date = history["travel_date"].max().date()
    target = parsed_date or _target_date(max_date, weekday_index)
    if weekday_index is None:
        weekday_index = target.weekday()

    feature_values = _prediction_feature_values(
        history, canonical_route, window_id, target
    )
    predicted = _predict_one(
        bundle, canonical_route, window_id, weekday_index, is_special, feature_values
    )
    route_name = bundle["route_names"].get(canonical_route, canonical_route)

    return {
        "status": "ok",
        "predictionStatus": "ok",
        "routeId": canonical_route,
        "selectedRoute": canonical_route,
        "route": {"id": canonical_route, "name": route_name},
        "routeName": route_name,
        "dayOfWeek": DAY_NAMES[weekday_index],
        "selectedTimeWindow": window_id,
        "timeWindow": window_id,
        "timeWindowLabel": _window_label(window_id),
        "specialEvent": bool(is_special),
        "predictedPassengers": predicted,
        "predictedDemand": predicted,
        "forecastDate": target.isoformat(),
        "model": bundle["model_name"],
        "modelStatus": "trained",
        "syntheticData": True,
        "note": bundle["forecast_note"],
    }


def get_forecast(
    day_of_week=None,
    special_event=False,
    route_id=None,
    time_window=None,
):
    """Predict all routes x time windows for a forecast date (from saved model)."""
    bundle = ensure_model()
    weekday_index = parse_day_of_week(day_of_week)
    is_special = parse_special_event(special_event)
    route_filter = None
    if route_id is not None and str(route_id).strip():
        route_filter = _resolve_route(bundle, route_id)
        if route_filter is None:
            raise ValueError(
                f"Unknown route '{route_id}'. Known routes: "
                f"{', '.join(bundle['known_routes'])}."
            )
    window_filter = parse_time_window(time_window)

    history, _, _ = _load_history_frame()
    history = clean_history(history)
    max_date = history["travel_date"].max().date()
    target = _target_date(max_date, weekday_index)
    if weekday_index is None:
        weekday_index = target.weekday()
    is_special = bool(is_special)

    known_routes = bundle["known_routes"]
    known_windows = bundle["known_windows"]
    predictions = []
    for canon_route in known_routes:
        route_name = bundle["route_names"].get(canon_route, canon_route)
        for window_id in known_windows:
            feature_values = _prediction_feature_values(
                history, canon_route, window_id, target
            )
            predicted = _predict_one(
                bundle,
                canon_route,
                window_id,
                weekday_index,
                is_special,
                feature_values,
            )
            predictions.append(
                {
                    "route": canon_route,
                    "routeName": route_name,
                    "timeWindow": window_id,
                    "timeWindowLabel": _window_label(window_id),
                    "passengers": predicted,
                    "specialEvent": is_special,
                }
            )

    # Last recorded actual day totals for reference (not a prediction).
    last_day = max_date
    last_rows = history[history["travel_date"].dt.date == last_day]
    last_totals = (
        last_rows.groupby("route_id")["passengers"].sum().round().astype(int).to_dict()
    )

    views = route_filter or None
    filtered = [
        item
        for item in predictions
        if (views is None or item["route"] == views)
        and (window_filter is None or item["timeWindow"] == window_filter)
    ]

    route_totals = []
    for canon_route in known_routes:
        if route_filter is not None and canon_route != route_filter:
            continue
        items = [item for item in filtered if item["route"] == canon_route]
        if not items:
            continue
        windows = {item["timeWindow"]: item["passengers"] for item in items}
        predicted_total = int(sum(windows.values()))
        peak_item = max(items, key=lambda item: item["passengers"])
        last_total = int(last_totals.get(canon_route, 0))
        change_pct = (
            round(100 * (predicted_total - last_total) / last_total, 1)
            if last_total
            else 0.0
        )
        route_totals.append(
            {
                "route": canon_route,
                "routeName": bundle["route_names"].get(canon_route, canon_route),
                "predicted": predicted_total,
                "lastRecorded": last_total,
                "changePct": change_pct,
                "peakWindow": peak_item["timeWindow"],
                "peakWindowLabel": peak_item["timeWindowLabel"],
                "windows": windows,
            }
        )
    route_totals.sort(key=lambda item: item["predicted"], reverse=True)

    window_totals = []
    for window in _window_metadata(known_windows):
        if window_filter is not None and window["id"] != window_filter:
            continue
        total = sum(
            item["passengers"]
            for item in filtered
            if item["timeWindow"] == window["id"]
        )
        window_totals.append(
            {
                "timeWindow": window["id"],
                "label": window["label"],
                "start": window["start"],
                "end": window["end"],
                "predicted": int(total),
            }
        )

    high_demand_routes = [
        {
            "rank": index + 1,
            "route": item["route"],
            "routeName": item["routeName"],
            "predicted": item["predicted"],
            "peakWindow": item["peakWindow"],
            "peakWindowLabel": item["peakWindowLabel"],
        }
        for index, item in enumerate(route_totals[:5])
    ]

    return {
        "status": "ok",
        "modelStatus": "trained",
        "modelName": bundle["model_name"],
        "modelParams": bundle["model_params"],
        "syntheticData": True,
        "trainedAt": bundle["trained_at"],
        "forecastDate": target.isoformat(),
        "dayOfWeek": DAY_NAMES[weekday_index],
        "dayType": "Weekend" if weekday_index >= 5 else "Weekday",
        "specialEvent": is_special,
        "lastRecordedDate": last_day.isoformat(),
        "windows": _window_metadata(known_windows),
        "predictions": filtered,
        "routeTotals": route_totals,
        "windowTotals": window_totals,
        "highDemandRoutes": high_demand_routes,
        "predictedTotal": int(sum(item["predicted"] for item in route_totals)),
        "filters": {
            "routeId": route_filter,
            "timeWindow": window_filter,
            "dayOfWeek": DAY_NAMES[weekday_index],
            "specialEvent": is_special,
        },
        "modelMetrics": bundle["model_metrics"],
        "baselineMetrics": bundle["baseline_metrics"],
        "note": bundle["forecast_note"],
    }


def get_model_forecasts(day_of_week=None, special_event=False):
    """Forecast plus a (route, window) -> passengers map for the allocator."""
    forecast = get_forecast(day_of_week=day_of_week, special_event=special_event)
    mapping = {
        (item["route"], item["timeWindow"]): item["passengers"]
        for item in forecast["predictions"]
    }
    return forecast, mapping
