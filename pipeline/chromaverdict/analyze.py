"""Orchestrates: detect -> warp -> ROI -> quality -> features -> adapter. Records every step that ran."""
from __future__ import annotations
import base64
from pathlib import Path
import cv2, numpy as np
from . import __version__
from .vision import detect_strip, warp_strip, extract_rois, white_balance, StripTemplate
from .quality import run_quality_checks, QualityConfig
from .color import roi_features
from .adapter import load_adapter

# Layout is a PLACEHOLDER until the real strip's pad positions are measured.
DEFAULT_TEMPLATES = {"ph": StripTemplate("ph", [(0.1, 0.30, 0.9, 0.55)], ["reaction pad"])}


def analyze_image(img_bgr: np.ndarray, strip_type: str, data_dir: Path,
                  templates: dict | None = None, ref_patch_bbox=None, qcfg: QualityConfig | None = None) -> dict:
    templates = templates or DEFAULT_TEMPLATES
    steps, warnings = [], []
    tpl = templates.get(strip_type)
    if tpl is None:
        return {"status": "unavailable", "stage": "template", "warnings": [f"no ROI template for strip type '{strip_type}'"],
                "pipeline_version": __version__}
    work = img_bgr
    if ref_patch_bbox:
        x0, y0, x1, y1 = ref_patch_bbox
        work = white_balance(img_bgr, img_bgr[y0:y1, x0:x1]); steps.append("white balance (reference patch)")
    else:
        warnings.append("white balance NOT applied: no reference patch supplied")
    det = detect_strip(work); steps.append("strip detection (Otsu contour, min-area rect)")
    if not det.found:
        q = run_quality_checks(work, 0.0, [], qcfg)
        return {"status": "quality_failed", "stage": "detection", "quality": q, "warnings": warnings + [det.reason],
                "steps_run": steps, "pipeline_version": __version__}
    warped = warp_strip(work, det.quad); steps.append("perspective correction")
    rois = extract_rois(warped, tpl); steps.append("ROI extraction")
    q = run_quality_checks(work, det.area_ratio, [r[1] for r in rois], qcfg); steps.append("quality checks (5)")
    out = {"quality": q, "steps_run": steps, "warnings": warnings, "pipeline_version": __version__,
           "roi_boxes_px": {n: b for n, _, b in rois},
           "roi_crops_png_b64": {n: base64.b64encode(cv2.imencode(".png", c)[1].tobytes()).decode() for n, c, _ in rois}}
    if not q["passed"]:
        out.update(status="quality_failed", stage="quality")
        return out
    feats = {n: roi_features(c) for n, c, _ in rois}; steps.append("colour features (RGB/HSV/CIELAB/hist/dominant)")
    adapter = load_adapter(strip_type, data_dir)
    first = next(iter(feats.values()))
    res = adapter.predict(first); steps.append(f"model adapter: {res.method or 'unavailable'}")
    out.update(status=res.status, stage="analysis", features=feats, result=res.to_dict(),
               warnings=warnings + res.warnings)
    return out
