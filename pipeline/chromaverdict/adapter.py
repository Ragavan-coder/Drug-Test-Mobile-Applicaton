"""Model adapter interface. Unsupported strip types return status 'unavailable'; no confidence is
ever fabricated. `uncertainty` stays None unless a calibrated method (validated on held-out data) is plugged in."""
from __future__ import annotations
import json
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Protocol
import numpy as np
from .color import delta_e2000

DEFAULT_FEATURE_GROUPS = ("lab_mean", "rgb_mean", "hsv_mean", "rgb_std", "dominant_rgb")
BASE_DISCLAIMER = "Presumptive research output. Not a substitute for accredited laboratory confirmation."


@dataclass
class AnalysisResult:
    status: str                      # "ok" | "unavailable"
    strip_type: str
    value: str | float | None = None
    uncertainty: dict | None = None  # only from a calibrated method
    model_version: str = "none"
    method: str = ""
    metadata: dict = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)

    def to_dict(self): return asdict(self)


class ModelAdapter(Protocol):
    strip_type: str
    def predict(self, features: dict) -> AnalysisResult: ...


def features_to_vector(features: dict, feature_groups: tuple[str, ...] | list[str] = DEFAULT_FEATURE_GROUPS) -> np.ndarray:
    """Flatten extracted ROI colour features into a deterministic 1D float64 vector."""
    vec: list[float] = []
    for group in feature_groups:
        if group not in features:
            raise ValueError(f"missing required colour feature group '{group}'")
        vals = features[group]
        if isinstance(vals, (list, tuple, np.ndarray)):
            vec.extend(float(v) for v in vals)
        else:
            vec.append(float(vals))
    return np.asarray(vec, dtype=np.float64)


class UnavailableAdapter:
    def __init__(self, strip_type: str, reason: str):
        self.strip_type, self.reason = strip_type, reason

    def predict(self, features: dict) -> AnalysisResult:
        return AnalysisResult("unavailable", self.strip_type, method="none",
                              warnings=[f"analysis unavailable: {self.reason}"])


class PhChartAdapter:
    """Nearest reference-chart step by CIEDE2000. The chart (Lab per pH step) must come from the
    project's own calibration (see calibrate_chart.py). It is NOT a probability model."""
    def __init__(self, chart: dict):
        self.strip_type = chart["strip_type"]
        self.chart = chart
        self.steps = chart["steps"]            # [{"label": "pH 7", "value": 7, "lab": [L,a,b]}, ...]
        self.model_version = f"ph-chart-{chart['chart_id']}-{chart['version']}"
        self.is_test_fixture = bool(chart.get("test_fixture", False))

    def predict(self, features: dict) -> AnalysisResult:
        lab = features["lab_mean"]
        ranked = sorted(((delta_e2000(lab, s["lab"]), s) for s in self.steps), key=lambda t: t[0])
        (d1, s1), (d2, s2) = ranked[0], ranked[1]
        warns = [BASE_DISCLAIMER]
        if self.is_test_fixture:
            warns.append("TEST FIXTURE chart: not a calibrated reference.")
        max_de = self.chart.get("max_accept_delta_e")
        if max_de is not None and d1 > max_de:
            return AnalysisResult("unavailable", self.strip_type, method="CIEDE2000 chart match",
                                  model_version=self.model_version,
                                  metadata={"best_delta_e": round(d1, 3)},
                                  warnings=warns + [f"no chart step within ΔE {max_de}: colour outside chart range"])
        return AnalysisResult(
            "ok", self.strip_type, value=s1["value"], uncertainty=None, model_version=self.model_version,
            method="CIEDE2000 nearest reference step",
            metadata={"matched_label": s1["label"], "delta_e": round(d1, 3),
                      "runner_up": s2["label"], "runner_up_delta_e": round(d2, 3),
                      "separation": round(d2 - d1, 3), "chart_id": self.chart["chart_id"],
                      "note": "separation is a raw distance margin, not a probability"},
            warnings=warns)


class SklearnModelAdapter:
    """Offline open-source scikit-learn model adapter loaded from a local joblib bundle."""
    def __init__(self, bundle: dict):
        self.strip_type = str(bundle["strip_type"])
        self.bundle = bundle
        self.estimator = bundle["estimator"]
        self.task = str(bundle.get("task", "regression"))
        self.algo = str(bundle.get("algo", type(self.estimator).__name__))
        self.feature_groups = tuple(bundle.get("feature_groups", DEFAULT_FEATURE_GROUPS))
        self.model_version = str(bundle.get("model_version", f"sklearn-{self.strip_type}-{self.algo}"))
        self.is_test_fixture = bool(bundle.get("test_fixture", False))
        self.calibrated = bool(bundle.get("calibrated", False))
        self.validation = dict(bundle.get("validation") or {})

    def predict(self, features: dict) -> AnalysisResult:
        vec = features_to_vector(features, self.feature_groups).reshape(1, -1)
        warns = [BASE_DISCLAIMER]
        if self.is_test_fixture:
            warns.append("TEST FIXTURE model: not calibrated on real strips.")
        if not self.calibrated:
            warns.append("Offline model is uncalibrated: no statistical confidence interval provided.")

        meta: dict = {
            "algo": self.algo,
            "task": self.task,
            "feature_groups": list(self.feature_groups),
            "offline": True,
        }
        if self.validation:
            meta["validation"] = self.validation

        uncertainty: dict | None = None
        if self.task == "classification":
            pred = self.estimator.predict(vec)[0]
            value: str | float = pred.item() if hasattr(pred, "item") else str(pred)
            if self.calibrated and self.validation.get("cv_accuracy") is not None:
                uncertainty = {"type": "cv_accuracy", "cv_accuracy": self.validation["cv_accuracy"]}
        else:
            pred = float(self.estimator.predict(vec)[0])
            value = round(pred, 3)
            if self.calibrated and self.validation.get("cv_mae") is not None:
                uncertainty = {
                    "type": "cv_mae",
                    "mae": self.validation["cv_mae"],
                    "rmse": self.validation.get("cv_rmse"),
                }

        return AnalysisResult(
            "ok",
            self.strip_type,
            value=value,
            uncertainty=uncertainty,
            model_version=self.model_version,
            method=f"offline scikit-learn ({self.algo})",
            metadata=meta,
            warnings=warns,
        )


def load_adapter(strip_type: str, data_dir: Path) -> ModelAdapter:
    model_file = data_dir / f"model_{strip_type}.joblib"
    if model_file.exists():
        import joblib
        bundle = joblib.load(model_file)
        if not isinstance(bundle, dict) or "estimator" not in bundle:
            return UnavailableAdapter(strip_type, f"invalid offline model bundle '{model_file.name}'")
        return SklearnModelAdapter(bundle)
    chart_file = data_dir / f"chart_{strip_type}.json"
    if chart_file.exists():
        return PhChartAdapter(json.loads(chart_file.read_text()))
    return UnavailableAdapter(strip_type, "no calibrated reference chart or validated model for this strip type")
