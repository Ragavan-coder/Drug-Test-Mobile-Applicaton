"""Link a capture to the nearest sensor reading. Never invents values."""
from __future__ import annotations
from datetime import datetime


def match_reading(capture_time: datetime, readings: list[dict], max_interval_s: float = 10.0) -> dict:
    """readings: [{'time': datetime, 'temperature_c', 'humidity_pct', 'lux', 'lux_source'}, ...]
    Returns a record with status in {fresh, stale, missing} and warnings."""
    warnings: list[str] = []
    if not readings:
        return {"status": "missing", "reading": None, "delta_s": None,
                "warnings": ["no sensor reading available: environmental record incomplete"]}
    best = min(readings, key=lambda r: abs((r["time"] - capture_time).total_seconds()))
    delta = abs((best["time"] - capture_time).total_seconds())
    status = "fresh" if delta <= max_interval_s else "stale"
    if status == "stale":
        warnings.append(f"nearest reading is {delta:.1f}s from capture (limit {max_interval_s}s)")
    src = best.get("lux_source")
    if src in ("SIM", "HOLD"):
        warnings.append(f"light is {'SIMULATED' if src == 'SIM' else 'HELD (not live)'}: not a measurement")
    return {"status": status, "reading": best, "delta_s": round(delta, 3),
            "max_interval_s": max_interval_s, "warnings": warnings}
