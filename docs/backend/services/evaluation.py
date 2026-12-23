"""Held-out forecast evaluation for the trained demand model.

The prediction model lives in services/demand_model.py. This module keeps the
evaluate_holdout() entry point used by the API and returns the saved model's
held-out evaluation (RandomForestRegressor vs the historical-average baseline)
on the last 3 days of simulated demand history in SQLite.

All results come from synthetic/simulated data and do not show real-world
public transport accuracy.
"""

from services.demand_model import get_evaluation


def evaluate_holdout():
    """Return the saved RandomForest evaluation and baseline comparison."""
    return get_evaluation()
