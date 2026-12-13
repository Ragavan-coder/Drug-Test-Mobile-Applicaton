# Model card: pH reference-chart matcher (`PhChartAdapter`)
- Type: nearest reference step by CIEDE2000 on mean CIELAB of the ROI. Not a learned model.
- Version: `ph-chart-<chart_id>-<version>`, stored with every result.
- Training data: none. Reference Lab values come from YOUR calibration (`python -m chromaverdict.calibrate_chart`).
- Validation: NONE YET. Required before enabling: held-out real strip photos, error table per pH step, under varied light.
- Supported strips: pH 1-14 only, and only once `data/chart_ph.json` exists. No file => "analysis unavailable".
- Confidence: not provided. `separation` (runner-up ΔE minus best ΔE) is a raw distance margin, not a probability.
- Known limits: ROI template in `analyze.py` is a placeholder until real pad positions are measured; white balance only with a reference patch; no temperature/humidity correction; not valid for drug-test strips.
