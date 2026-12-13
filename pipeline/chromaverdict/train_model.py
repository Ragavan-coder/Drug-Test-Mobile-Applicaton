"""Train an offline open-source scikit-learn model for CHROMAVERDICT strip analysis.

Usage examples:
  python -m chromaverdict.train_model --strip-type ph --out data/model_ph.joblib \\
    "4.0=imgs/ph4_1.jpg" "4.0=imgs/ph4_2.jpg" "7.0=imgs/ph7_1.jpg" "10.0=imgs/ph10_1.jpg"

  python -m chromaverdict.train_model --strip-type ph --manifest data/samples.csv --extract-strip
"""
from __future__ import annotations
import argparse
import csv
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
import cv2
import joblib
import numpy as np
from sklearn.ensemble import ExtraTreesClassifier, ExtraTreesRegressor, RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import accuracy_score, mean_absolute_error, root_mean_squared_error
from sklearn.model_selection import KFold, StratifiedKFold, cross_val_predict
from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from .adapter import DEFAULT_FEATURE_GROUPS, features_to_vector
from .analyze import DEFAULT_TEMPLATES
from .color import roi_features
from .vision import detect_strip, extract_rois, warp_strip


def build_estimator(task: str, algo: str):
    """Build an open-source scikit-learn estimator for regression or classification."""
    if task == "regression":
        builders = {
            "extra_trees": lambda: ExtraTreesRegressor(n_estimators=200, random_state=0),
            "random_forest": lambda: RandomForestRegressor(n_estimators=200, random_state=0),
            "ridge": lambda: Pipeline([("scaler", StandardScaler()), ("model", Ridge(alpha=1.0))]),
            "knn": lambda: Pipeline([("scaler", StandardScaler()), ("model", KNeighborsRegressor(n_neighbors=3, weights="distance"))]),
        }
    elif task == "classification":
        builders = {
            "extra_trees": lambda: ExtraTreesClassifier(n_estimators=200, random_state=0),
            "random_forest": lambda: RandomForestClassifier(n_estimators=200, random_state=0),
            "logreg": lambda: Pipeline([("scaler", StandardScaler()), ("model", LogisticRegression(max_iter=1000, random_state=0))]),
            "knn": lambda: Pipeline([("scaler", StandardScaler()), ("model", KNeighborsClassifier(n_neighbors=3, weights="distance"))]),
        }
    else:
        raise ValueError(f"unsupported task '{task}' (expected 'regression' or 'classification')")

    if algo not in builders:
        raise ValueError(f"unsupported algo '{algo}' for task '{task}'; choose from {sorted(builders)}")
    return builders[algo]()


def extract_features_from_image(
    img_bgr: np.ndarray,
    strip_type: str,
    extract_strip: bool = False,
) -> dict:
    """Extract ROI colour features from either a cropped patch or a full strip photograph."""
    if not extract_strip:
        return roi_features(img_bgr)
    tpl = DEFAULT_TEMPLATES.get(strip_type)
    if tpl is None:
        raise ValueError(f"no ROI template defined for strip_type '{strip_type}'")
    det = detect_strip(img_bgr)
    if not det.found:
        raise ValueError(f"strip not detected in training image: {det.reason}")
    warped = warp_strip(img_bgr, det.quad)
    rois = extract_rois(warped, tpl)
    return roi_features(rois[0][1])


def train_and_save_model(
    strip_type: str,
    samples: list[tuple[dict, float | str]],
    out_path: Path,
    task: str = "regression",
    algo: str = "extra_trees",
    version: str = "1",
    calibrated: bool = False,
    test_fixture: bool = False,
    feature_groups: tuple[str, ...] = DEFAULT_FEATURE_GROUPS,
) -> dict:
    """Fit a scikit-learn estimator on extracted colour features, evaluate via CV when possible, and save .joblib."""
    if len(samples) < 2:
        raise ValueError("at least 2 labelled samples are required to train a model")

    X = np.vstack([features_to_vector(feat, feature_groups) for feat, _ in samples])
    y_raw = [float(target) if task == "regression" else str(target) for _, target in samples]
    y = np.asarray(y_raw)

    estimator = build_estimator(task, algo)
    validation: dict = {"n_samples": len(samples), "cv_folds": 0}

    if task == "regression" and len(samples) >= 5:
        n_splits = min(5, len(samples))
        cv = KFold(n_splits=n_splits, shuffle=True, random_state=0)
        preds = cross_val_predict(build_estimator(task, algo), X, y, cv=cv)
        validation.update(
            cv_folds=n_splits,
            cv_mae=round(float(mean_absolute_error(y, preds)), 4),
            cv_rmse=round(float(root_mean_squared_error(y, preds)), 4),
        )
    elif task == "classification":
        counts = Counter(y_raw)
        min_count = min(counts.values())
        if len(counts) >= 2 and min_count >= 2 and len(samples) >= 4:
            n_splits = min(5, min_count)
            cv = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=0)
            preds = cross_val_predict(build_estimator(task, algo), X, y, cv=cv)
            validation.update(
                cv_folds=n_splits,
                cv_accuracy=round(float(accuracy_score(y, preds)), 4),
            )

    # Never mark a model as calibrated when cross-validation could not run.
    effective_calibrated = bool(calibrated and validation["cv_folds"] > 0)

    estimator.fit(X, y)
    bundle = {
        "strip_type": strip_type,
        "task": task,
        "algo": algo,
        "model_version": f"sklearn-{strip_type}-{algo}-v{version}",
        "feature_groups": list(feature_groups),
        "estimator": estimator,
        "validation": validation,
        "calibrated": effective_calibrated,
        "test_fixture": bool(test_fixture),
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, out_path)
    return bundle


def _load_image_samples(
    strip_type: str,
    pairs: list[str],
    manifest: Path | None,
    extract_strip: bool,
    task: str,
) -> list[tuple[dict, float | str]]:
    items: list[tuple[str, str]] = []
    if manifest is not None:
        with manifest.open("r", newline="", encoding="utf-8") as fh:
            reader = csv.DictReader(fh)
            for row in reader:
                path = row.get("image_path") or row.get("path")
                val = row.get("value")
                if not path or val is None:
                    raise ValueError("manifest CSV must contain 'value' and 'image_path' (or 'path') columns")
                items.append((val.strip(), path.strip()))
    for pair in pairs:
        if "=" not in pair:
            raise ValueError(f"expected VALUE=IMAGE_PATH, got '{pair}'")
        val, path = pair.split("=", 1)
        items.append((val.strip(), path.strip()))

    samples: list[tuple[dict, float | str]] = []
    for val_str, path in items:
        img = cv2.imread(path)
        if img is None:
            raise SystemExit(f"cannot read image '{path}'")
        feats = extract_features_from_image(img, strip_type, extract_strip=extract_strip)
        target: float | str = float(val_str) if task == "regression" else val_str
        samples.append((feats, target))
    return samples


def main() -> None:
    ap = argparse.ArgumentParser(description="Train an offline scikit-learn model bundle for CHROMAVERDICT.")
    ap.add_argument("--strip-type", required=True)
    ap.add_argument("--out", default=None, help="Output .joblib path (defaults to data/model_<strip_type>.joblib)")
    ap.add_argument("--task", choices=["regression", "classification"], default="regression")
    ap.add_argument("--algo", default="extra_trees", help="extra_trees, random_forest, ridge, logreg, or knn")
    ap.add_argument("--version", default="1")
    ap.add_argument("--manifest", type=Path, default=None, help="Optional CSV with value,image_path columns")
    ap.add_argument("--extract-strip", action="store_true", help="Detect strip and extract ROI instead of using full image as patch")
    ap.add_argument("--calibrated", action="store_true", help="Expose CV validation error as uncertainty (only when CV runs)")
    ap.add_argument("--test-fixture", action="store_true", help="Mark saved model as a non-clinical test fixture")
    ap.add_argument("pairs", nargs="*", help="Labelled image pairs in VALUE=IMAGE_PATH format")
    args = ap.parse_args()

    out_path = Path(args.out) if args.out else Path("data") / f"model_{args.strip_type}.joblib"
    samples = _load_image_samples(args.strip_type, args.pairs, args.manifest, args.extract_strip, args.task)
    bundle = train_and_save_model(
        strip_type=args.strip_type,
        samples=samples,
        out_path=out_path,
        task=args.task,
        algo=args.algo,
        version=args.version,
        calibrated=args.calibrated,
        test_fixture=args.test_fixture,
    )
    print(f"wrote {out_path} ({bundle['model_version']}) validation={bundle['validation']}")


if __name__ == "__main__":
    main()

