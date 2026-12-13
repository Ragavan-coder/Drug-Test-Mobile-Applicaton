"""Five image-quality checks. Thresholds are UNCALIBRATED DEFAULTS until calibration
experiments are run; the app must display `thresholds_status` with every result."""
from __future__ import annotations
from dataclasses import dataclass, asdict
import cv2, numpy as np

THRESHOLDS_STATUS = "uncalibrated defaults"


@dataclass
class QualityConfig:
    min_sharpness: float = 100.0     # Laplacian variance
    min_exposure: float = 60.0       # mean gray
    max_exposure: float = 200.0
    max_glare_ratio: float = 0.02    # fraction of saturated pixels (all channels >= sat_level)
    sat_level: int = 250
    min_coverage: float = 0.05       # strip bbox area / image area
    max_coverage: float = 0.90
    min_roi_visible: float = 0.85    # fraction of ROI pixels neither saturated nor black
    dark_level: int = 15


def _check(name, value, ok, reason_fail, threshold):
    return {"name": name, "score": round(float(value), 4), "passed": bool(ok),
            "threshold": threshold, "reason": None if ok else reason_fail}


def run_quality_checks(img_bgr, strip_bbox_area_ratio, roi_masks_bgr, cfg: QualityConfig | None = None) -> dict:
    """img_bgr: full captured image. strip_bbox_area_ratio: from detection (0 if not found).
    roi_masks_bgr: list of ROI crops (BGR) after warp."""
    cfg = cfg or QualityConfig()
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    sharp = cv2.Laplacian(gray, cv2.CV_64F).var()
    mean_i = float(gray.mean())
    glare = float((img_bgr.min(axis=2) >= cfg.sat_level).mean())
    vis = []
    for roi in roi_masks_bgr:
        ok = (roi.min(axis=2) < cfg.sat_level) & (roi.max(axis=2) > cfg.dark_level)
        vis.append(float(ok.mean()))
    roi_vis = min(vis) if vis else 0.0
    checks = [
        _check("sharpness", sharp, sharp >= cfg.min_sharpness, "Image is blurred. Hold steady and refocus.", f">= {cfg.min_sharpness}"),
        _check("exposure", mean_i, cfg.min_exposure <= mean_i <= cfg.max_exposure,
               "Too dark." if mean_i < cfg.min_exposure else "Too bright.", f"{cfg.min_exposure}-{cfg.max_exposure}"),
        _check("glare", glare, glare <= cfg.max_glare_ratio, "Glare or reflections detected.", f"<= {cfg.max_glare_ratio}"),
        _check("framing", strip_bbox_area_ratio, cfg.min_coverage <= strip_bbox_area_ratio <= cfg.max_coverage,
               "Strip not found or wrongly framed." if strip_bbox_area_ratio < cfg.min_coverage else "Strip too close.",
               f"{cfg.min_coverage}-{cfg.max_coverage}"),
        _check("roi_visibility", roi_vis, roi_vis >= cfg.min_roi_visible, "Reaction area partly hidden by glare or shadow.", f">= {cfg.min_roi_visible}"),
    ]
    return {"passed": all(c["passed"] for c in checks), "checks": checks,
            "thresholds_status": THRESHOLDS_STATUS, "config": asdict(cfg)}
