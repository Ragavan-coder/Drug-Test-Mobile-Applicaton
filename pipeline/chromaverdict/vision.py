"""Strip detection, perspective correction, ROI extraction, white balance (OpenCV)."""
from __future__ import annotations
from dataclasses import dataclass
import cv2, numpy as np

CANON_W, CANON_H = 120, 720  # canonical upright strip size (px)


@dataclass
class StripTemplate:
    """ROI boxes as fractions of the canonical strip: (x0, y0, x1, y1) in 0..1."""
    strip_type: str
    rois: list[tuple[float, float, float, float]]
    names: list[str]


@dataclass
class Detection:
    found: bool
    quad: np.ndarray | None
    area_ratio: float
    reason: str | None = None


def detect_strip(img_bgr: np.ndarray, min_aspect: float = 3.0) -> Detection:
    h, w = img_bgr.shape[:2]
    blur = cv2.GaussianBlur(cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY), (5, 5), 0)
    best = None
    # Strip may be lighter or darker than background: try both polarities.
    for flag in (cv2.THRESH_BINARY, cv2.THRESH_BINARY_INV):
        _, th = cv2.threshold(blur, 0, 255, flag + cv2.THRESH_OTSU)
        th = cv2.morphologyEx(th, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
        cnts, _ = cv2.findContours(th, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in cnts:
            (cx, cy), (rw, rh), ang = cv2.minAreaRect(c)
            if min(rw, rh) < 5:
                continue
            aspect = max(rw, rh) / min(rw, rh)
            area = rw * rh
            if aspect >= min_aspect and area < 0.95 * w * h and (best is None or area > best[0]):
                best = (area, cv2.boxPoints(((cx, cy), (rw, rh), ang)))
    if best is None:
        return Detection(False, None, 0.0, "no strip-shaped object found")
    return Detection(True, order_quad(best[1]), best[0] / (w * h))


def order_quad(pts: np.ndarray) -> np.ndarray:
    """Order as: long-axis start-left, start-right, end-right, end-left (top-left, top-right, bottom-right, bottom-left
    after making the long side vertical)."""
    pts = np.asarray(pts, np.float32)
    c = pts.mean(axis=0)
    ang = np.arctan2(pts[:, 1] - c[1], pts[:, 0] - c[0])
    pts = pts[np.argsort(ang)]  # clockwise from -pi: roughly TL, TR, BR, BL after rotate
    # pick start corner = top-left-most
    s = pts.sum(axis=1)
    i = int(np.argmin(s))
    pts = np.roll(pts, -i, axis=0)
    e01 = np.linalg.norm(pts[1] - pts[0]); e12 = np.linalg.norm(pts[2] - pts[1])
    if e01 > e12:  # long edge is 0->1: rotate labelling so long edge is vertical (0->3)
        pts = np.roll(pts, -1, axis=0)
    return pts


def warp_strip(img_bgr: np.ndarray, quad: np.ndarray) -> np.ndarray:
    dst = np.array([[0, 0], [CANON_W - 1, 0], [CANON_W - 1, CANON_H - 1], [0, CANON_H - 1]], np.float32)
    M = cv2.getPerspectiveTransform(quad.astype(np.float32), dst)
    return cv2.warpPerspective(img_bgr, M, (CANON_W, CANON_H), flags=cv2.INTER_AREA)


def extract_rois(warped: np.ndarray, tpl: StripTemplate, margin: float = 0.15):
    """Crops each ROI, shrunk by `margin` to avoid edge bleed. Returns list of (name, crop, box_px)."""
    out = []
    for name, (x0, y0, x1, y1) in zip(tpl.names, tpl.rois):
        dx, dy = (x1 - x0) * margin, (y1 - y0) * margin
        bx = (int((x0 + dx) * CANON_W), int((y0 + dy) * CANON_H), int((x1 - dx) * CANON_W), int((y1 - dy) * CANON_H))
        out.append((name, warped[bx[1]:bx[3], bx[0]:bx[2]].copy(), bx))
    return out


def white_balance(img_bgr: np.ndarray, ref_patch_bgr: np.ndarray, target: float = 200.0) -> np.ndarray:
    """Per-channel gain so a neutral reference patch becomes neutral grey of level `target`."""
    means = ref_patch_bgr.reshape(-1, 3).mean(axis=0)
    if np.any(means < 1):
        raise ValueError("reference patch too dark for white balance")
    gains = target / means
    return np.clip(img_bgr.astype(np.float32) * gains, 0, 255).astype(np.uint8)
