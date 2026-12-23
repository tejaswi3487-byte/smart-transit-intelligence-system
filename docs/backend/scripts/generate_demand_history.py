"""Generate simulated route-level passenger demand for the prototype dataset.

Output: backend/data/demand_history_sample.csv
Columns: date, route_id, window_id, passengers, split

- 12 routes x 21 days x 4 time windows = 1008 rows.
- The last 3 days are marked as the held-out test split.
- This is SIMULATED data, not real transport data.

Run from the backend folder:
    .venv/Scripts/python.exe scripts/generate_demand_history.py
"""

import csv
import random
import sys
from datetime import date, timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from sample_data import ROUTE_DEMAND, SERVICE_WINDOWS  # noqa: E402

OUTPUT_PATH = BASE_DIR / "data" / "demand_history_sample.csv"
START_DATE = date(2026, 12, 1)
DAYS = 21
TEST_DAYS = 3

# Monday = 0 ... Sunday = 6 (sample day-of-week factors)
DAY_FACTOR = {
    0: 1.00,
    1: 1.00,
    2: 1.02,
    3: 1.00,
    4: 1.08,
    5: 0.85,
    6: 0.70,
}


def generate_rows():
    rng = random.Random(2026)
    rows = []
    for route in ROUTE_DEMAND:
        route_factor = 0.95 + rng.random() * 0.10
        for day_index in range(DAYS):
            current = START_DATE + timedelta(days=day_index)
            split = "test" if day_index >= DAYS - TEST_DAYS else "train"
            for window in SERVICE_WINDOWS:
                noise = 1.0 + (rng.random() - 0.5) * 0.12
                base = route["predicted"] * window["share"]
                passengers = round(
                    base * DAY_FACTOR[current.weekday()] * route_factor * noise
                )
                rows.append(
                    {
                        "date": current.isoformat(),
                        "route_id": route["route"],
                        "window_id": window["id"],
                        "passengers": max(0, passengers),
                        "split": split,
                    }
                )
    return rows


def main():
    rows = generate_rows()
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUTPUT_PATH, "w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(
            handle, fieldnames=["date", "route_id", "window_id", "passengers", "split"]
        )
        writer.writeheader()
        writer.writerows(rows)

    train_rows = sum(1 for row in rows if row["split"] == "train")
    print(
        f"Wrote {len(rows)} rows to {OUTPUT_PATH} "
        f"(train={train_rows}, test={len(rows) - train_rows})"
    )


if __name__ == "__main__":
    main()
