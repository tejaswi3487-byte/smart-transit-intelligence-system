"""Passenger complaint classification with TF-IDF and Logistic Regression.

The training data is simulated. It is not real passenger feedback. The model
gives a planning aid for the transport manager; its prediction is not a
verified incident and low-confidence predictions are marked for manual review.
"""

import json
import math
import re
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.feature_extraction.text import TfidfVectorizer

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = BASE_DIR / "data" / "complaint_samples.csv"
MODEL_DIR = BASE_DIR / "models"
MODEL_PATH = MODEL_DIR / "complaint_classifier.joblib"
EVALUATION_PATH = MODEL_DIR / "complaint_classifier_evaluation.json"

CATEGORIES = [
    "Bus delay",
    "Overcrowding",
    "Bus availability",
    "Route-related issue",
    "Staff-related issue",
    "Other",
]
CONFIDENCE_REVIEW_THRESHOLD = 0.60
RANDOM_STATE = 42

_MODEL_CACHE = {"bundle": None, "mtime": None}


def _clean_text(text):
    text = str(text or "").lower().strip()
    text = re.sub(r"[^a-z0-9\\s]", " ", text)
    text = re.sub(r"\\s+", " ", text)
    return text


def load_training_data():
    if not DATA_PATH.exists():
        raise FileNotFoundError(f"Simulated complaint dataset not found: {DATA_PATH}")
    frame = pd.read_csv(DATA_PATH)
    required = {"complaint_text", "category"}
    if not required.issubset(frame.columns):
        raise ValueError("Complaint dataset must contain complaint_text and category columns.")
    frame = frame.dropna(subset=["complaint_text", "category"]).copy()
    frame["complaint_text"] = frame["complaint_text"].astype(str)
    frame["category"] = frame["category"].astype(str)
    frame = frame[frame["category"].isin(CATEGORIES)]
    frame["clean_text"] = frame["complaint_text"].map(_clean_text)
    frame = frame[frame["clean_text"].str.len() > 0]
    if frame.empty:
        raise ValueError("No valid complaint training rows were found.")
    return frame


def build_pipeline():
    return Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    preprocessor=_clean_text,
                    lowercase=True,
                    stop_words="english",
                    ngram_range=(1, 2),
                    min_df=1,
                    max_features=5000,
                ),
            ),
            (
                "classifier",
                LogisticRegression(
                    solver="newton-cg",
                    C=5.0,
                    max_iter=2000,
                    class_weight="balanced",
                    random_state=RANDOM_STATE,
                ),
            ),
        ]
    )


def train_and_save():
    frame = load_training_data()
    X = frame["complaint_text"]
    y = frame["category"]

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.2,
        random_state=RANDOM_STATE,
        stratify=y,
    )

    pipeline = build_pipeline()
    pipeline.fit(X_train, y_train)

    y_pred = pipeline.predict(X_test)
    y_proba = pipeline.predict_proba(X_test)
    confidence = y_proba.max(axis=1)

    labels = CATEGORIES
    matrix = confusion_matrix(y_test, y_pred, labels=labels)
    report = classification_report(
        y_test,
        y_pred,
        labels=labels,
        output_dict=True,
        zero_division=0,
    )

    metrics = {
        "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
        "precisionWeighted": round(
            float(precision_score(y_test, y_pred, average="weighted", zero_division=0)), 4
        ),
        "recallWeighted": round(
            float(recall_score(y_test, y_pred, average="weighted", zero_division=0)), 4
        ),
        "f1Weighted": round(
            float(f1_score(y_test, y_pred, average="weighted", zero_division=0)), 4
        ),
        "precisionMacro": round(
            float(precision_score(y_test, y_pred, average="macro", zero_division=0)), 4
        ),
        "recallMacro": round(
            float(recall_score(y_test, y_pred, average="macro", zero_division=0)), 4
        ),
        "f1Macro": round(
            float(f1_score(y_test, y_pred, average="macro", zero_division=0)), 4
        ),
        "perClass": {
            label: {
                "precision": round(float(report.get(label, {}).get("precision", 0.0)), 4),
                "recall": round(float(report.get(label, {}).get("recall", 0.0)), 4),
                "f1": round(float(report.get(label, {}).get("f1-score", 0.0)), 4),
                "support": int(report.get(label, {}).get("support", 0)),
            }
            for label in labels
        },
        "confusionMatrix": {
            "labels": labels,
            "values": matrix.tolist(),
        },
    }

    evaluation = {
        "model": "LogisticRegression",
        "vectorizer": "TF-IDF",
        "dataset": {
            "path": str(DATA_PATH.relative_to(BASE_DIR)),
            "simulated": True,
            "totalRows": int(len(frame)),
            "trainRows": int(len(X_train)),
            "testRows": int(len(X_test)),
            "categories": labels,
            "classCounts": frame["category"].value_counts().sort_index().to_dict(),
        },
        "metrics": metrics,
        "confidence": {
            "mean": round(float(confidence.mean()), 4),
            "min": round(float(confidence.min()), 4),
            "max": round(float(confidence.max()), 4),
            "reviewThreshold": CONFIDENCE_REVIEW_THRESHOLD,
        },
        "note": (
            "Synthetic-data result. Training and test complaints are simulated. "
            "The metrics do not show real-world complaint classification accuracy."
        ),
    }

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    bundle = {
        "model": pipeline,
        "categories": labels,
        "evaluation": evaluation,
        "trainedAt": pd.Timestamp.now().isoformat(),
    }
    joblib.dump(bundle, MODEL_PATH)
    with open(EVALUATION_PATH, "w", encoding="utf-8") as file:
        json.dump(evaluation, file, indent=2)
    _MODEL_CACHE["bundle"] = bundle
    _MODEL_CACHE["mtime"] = MODEL_PATH.stat().st_mtime
    return bundle


def load_classifier():
    if MODEL_PATH.exists():
        mtime = MODEL_PATH.stat().st_mtime
        if _MODEL_CACHE["bundle"] is not None and _MODEL_CACHE["mtime"] == mtime:
            return _MODEL_CACHE["bundle"]
        bundle = joblib.load(MODEL_PATH)
        _MODEL_CACHE["bundle"] = bundle
        _MODEL_CACHE["mtime"] = mtime
        return bundle
    return train_and_save()


def get_evaluation():
    bundle = load_classifier()
    return bundle["evaluation"]


def classify_text(text):
    text = str(text or "").strip()
    if len(text) < 3:
        return {
            "category": "Other",
            "confidence": 0.0,
            "needsReview": True,
            "reviewReason": "Complaint text is too short to classify.",
            "topCategories": [],
        }

    bundle = load_classifier()
    pipeline = bundle["model"]
    categories = bundle["categories"]
    probabilities = pipeline.predict_proba([text])[0]
    classes = list(pipeline.named_steps["classifier"].classes_)
    order = sorted(range(len(classes)), key=lambda index: probabilities[index], reverse=True)
    top = [
        {
            "category": classes[index],
            "confidence": round(float(probabilities[index]), 4),
        }
        for index in order[:3]
    ]
    best_index = int(np.argmax(probabilities))
    category = classes[best_index]
    confidence = float(probabilities[best_index])
    needs_review = confidence < CONFIDENCE_REVIEW_THRESHOLD
    review_reason = None
    if needs_review:
        review_reason = (
            "Classifier confidence is below the review threshold. "
            "A person should check this complaint."
        )
    return {
        "category": category,
        "confidence": round(confidence, 4),
        "needsReview": needs_review,
        "reviewReason": review_reason,
        "topCategories": top,
        "model": "TF-IDF + Logistic Regression",
        "simulatedTrainingData": True,
    }
