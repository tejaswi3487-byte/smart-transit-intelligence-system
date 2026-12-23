"""Train and save the passenger demand forecasting model.

Run from the backend folder:
    .venv/Scripts/python.exe scripts/train_demand_model.py

Output: backend/models/demand_forest.joblib
The model is a scikit-learn RandomForestRegressor trained on simulated demand
history stored in SQLite (demand_history table).
"""

import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from database import init_db  # noqa: E402
from services.demand_model import MODEL_PATH, train_and_save  # noqa: E402


def main():
    init_db()
    bundle = train_and_save()
    dataset = bundle["dataset"]
    model_metrics = bundle["model_metrics"]
    baseline_metrics = bundle["baseline_metrics"]

    print("Model:", bundle["model_name"], bundle["model_params"])
    print("Saved model:", MODEL_PATH)
    print(
        f"Training records: {dataset['trainRows']} "
        f"({dataset['trainDays']} days, {dataset['trainStart']} to {dataset['trainEnd']})"
    )
    print(
        f"Test records: {dataset['testRows']} "
        f"({dataset['testDays']} days, {dataset['testStart']} to {dataset['testEnd']})"
    )
    print(
        "RandomForest held-out: "
        f"MAE {model_metrics['mae']}, RMSE {model_metrics['rmse']}, "
        f"MAPE {model_metrics['mapePct']}%"
    )
    print(
        "Baseline held-out:     "
        f"MAE {baseline_metrics['mae']}, RMSE {baseline_metrics['rmse']}, "
        f"MAPE {baseline_metrics['mapePct']}%"
    )
    print("Note:", bundle["evaluation_note"])


if __name__ == "__main__":
    main()
