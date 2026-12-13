"""Colour features and CIEDE2000. Images are BGR uint8 (OpenCV convention)."""
from __future__ import annotations
import cv2, numpy as np
from skimage.color import rgb2lab, deltaE_ciede2000


def bgr_to_lab(bgr: np.ndarray) -> np.ndarray:
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB).astype(np.float64) / 255.0
    return rgb2lab(rgb)


def rgb_triplet_to_lab(rgb) -> np.ndarray:
    arr = np.asarray(rgb, dtype=np.float64).reshape(1, 1, 3) / 255.0
    return rgb2lab(arr).reshape(3)


def delta_e2000(lab1, lab2) -> float:
    a = np.asarray(lab1, dtype=np.float64).reshape(1, 1, 3)
    b = np.asarray(lab2, dtype=np.float64).reshape(1, 1, 3)
    return float(deltaE_ciede2000(a, b).reshape(()))


def dominant_colour(bgr: np.ndarray, k: int = 3) -> list[int]:
    """Most populated k-means cluster centre, returned as [R, G, B]."""
    px = bgr.reshape(-1, 3).astype(np.float32)
    if len(px) < k:
        c = px.mean(axis=0)
        return [int(round(v)) for v in c[::-1]]
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 1.0)
    cv2.setRNGSeed(0)
    _, labels, centres = cv2.kmeans(px, k, None, crit, 3, cv2.KMEANS_PP_CENTERS)
    top = np.bincount(labels.ravel()).argmax()
    return [int(round(v)) for v in centres[top][::-1]]


def roi_features(roi_bgr: np.ndarray, mask: np.ndarray | None = None) -> dict:
    """Per-ROI colour description. `mask` (uint8, 255 = use) excludes glare/dark pixels."""
    if mask is None:
        mask = np.full(roi_bgr.shape[:2], 255, np.uint8)
    sel = mask > 0
    if sel.sum() == 0:
        raise ValueError("ROI has no usable pixels")
    px = roi_bgr[sel]
    rgb_mean = px[:, ::-1].mean(axis=0)
    rgb_std = px[:, ::-1].std(axis=0)
    hsv = cv2.cvtColor(roi_bgr, cv2.COLOR_BGR2HSV_FULL)[sel].astype(np.float64)
    lab_mean = bgr_to_lab(roi_bgr)[sel].mean(axis=0)
    hist = [np.histogram(px[:, c], bins=16, range=(0, 256))[0].tolist() for c in (2, 1, 0)]  # R,G,B
    rgb_i = [int(round(v)) for v in rgb_mean]
    return {
        "pixels_used": int(sel.sum()),
        "rgb_mean": [round(float(v), 2) for v in rgb_mean],
        "rgb_std": [round(float(v), 2) for v in rgb_std],
        "hsv_mean": [round(float(hsv[:, 0].mean() * 360 / 255), 2),
                     round(float(hsv[:, 1].mean() / 255 * 100), 2),
                     round(float(hsv[:, 2].mean() / 255 * 100), 2)],  # H deg, S %, V %
        "lab_mean": [round(float(v), 3) for v in lab_mean],
        "hex": "#%02X%02X%02X" % tuple(rgb_i),
        "histogram_rgb_16bin": hist,
        "dominant_rgb": dominant_colour(roi_bgr[sel].reshape(-1, 1, 3)),
    }
