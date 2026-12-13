"""Build a reference chart JSON from YOUR labelled reference photos.
Usage: python -m chromaverdict.calibrate_chart --strip-type ph --chart-id lotA --version 1 \
         --out data/chart_ph.json  "pH 4=imgs/ph4.jpg" "pH 7=imgs/ph7.jpg" ...
Each image must show only the reference patch (cropped). Value = number after 'pH'."""
import argparse, json, re, cv2
from .color import roi_features

ap = argparse.ArgumentParser()
ap.add_argument("--strip-type", required=True); ap.add_argument("--chart-id", required=True)
ap.add_argument("--version", required=True); ap.add_argument("--out", required=True)
ap.add_argument("--max-accept-delta-e", type=float, default=None)
ap.add_argument("pairs", nargs="+")
a = ap.parse_args()
steps = []
for p in a.pairs:
    label, path = p.split("=", 1)
    img = cv2.imread(path)
    if img is None: raise SystemExit(f"cannot read {path}")
    f = roi_features(img)
    steps.append({"label": label, "value": float(re.findall(r"[\d.]+", label)[0]), "lab": f["lab_mean"], "source_image": path})
json.dump({"strip_type": a.strip_type, "chart_id": a.chart_id, "version": a.version,
           "max_accept_delta_e": a.max_accept_delta_e, "steps": steps}, open(a.out, "w"), indent=2)
print(f"wrote {a.out} with {len(steps)} steps")
