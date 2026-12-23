"""Train and save the passenger complaint classifier.

Run from the backend folder:
    .venv/Scripts/python.exe scripts/train_complaint_classifier.py

Output:
    backend/models/complaint_classifier.joblib
    backend/models/complaint_classifier_evaluation.json
"""

import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR))

from services.complaint_classifier import train_and_save


def main():
    bundle = train_and_save()
    evaluation = bundle["evaluation"]
    metrics = evaluation["metrics"]
    dataset = evaluation["dataset"]
    print("Model: TF-IDF + Logistic Regression")
    print("Saved model:", BASE_DIR / "models" / "complaint_classifier.joblib")
    print(f"Training rows: {dataset['trainRows']}")
    print(f"Test rows: {dataset['testRows']}")
    print(f"Accuracy: {metrics['accuracy']}")
    print(f"Precision (weighted): {metrics['precisionWeighted']}")
    print(f"Recall (weighted): {metrics['recallWeighted']}")
    print(f"F1 (weighted): {metrics['f1Weighted']}")
    print("Confusion matrix labels:", evaluation["metrics"]["confusionMatrix"]["labels"])
    print("Note:", evaluation["note"])


if __name__ == "__main__":
    main()
