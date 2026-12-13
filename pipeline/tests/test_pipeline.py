import json, sys, unittest, tempfile
from datetime import datetime, timedelta
from pathlib import Path
import numpy as np, cv2
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from chromaverdict.color import rgb_triplet_to_lab, delta_e2000, roi_features
from chromaverdict.quality import run_quality_checks
from chromaverdict.vision import detect_strip, warp_strip
from chromaverdict.analyze import analyze_image
from chromaverdict.adapter import PhChartAdapter, SklearnModelAdapter, load_adapter
from chromaverdict.train_model import train_and_save_model
from chromaverdict.sync import match_reading
from chromaverdict import evidence
from chromaverdict.report import build_report


def synth(pad_rgb=(200, 120, 40), angle=12, bg=60, size=(900, 700)):
    """Light strip on a darker background with one coloured pad at the template ROI. SYNTHETIC TEST IMAGE."""
    img = np.full((size[1], size[0], 3), bg, np.uint8)
    strip = np.full((720, 120, 3), 235, np.uint8)
    strip[216:396, 12:108] = pad_rgb[::-1]            # ROI (0.30-0.55 of height, 0.1-0.9 width)
    strip = cv2.GaussianBlur(strip, (0, 0), 0.8)
    for y in range(0, 720, 24): strip[y:y+1, :] = (200, 200, 200)  # texture so Laplacian variance is realistic
    M = cv2.getRotationMatrix2D((60, 360), angle, 0.8)
    M[:, 2] += (size[0] / 2 - 60, size[1] / 2 - 360)
    mask = cv2.warpAffine(np.full(strip.shape[:2], 255, np.uint8), M, size)
    warped = cv2.warpAffine(strip, M, size)
    img[mask > 0] = warped[mask > 0]
    return img


class ColorTests(unittest.TestCase):
    def test_known_lab(self):
        lab = rgb_triplet_to_lab((255, 255, 255)); self.assertAlmostEqual(lab[0], 100, 1)
        self.assertAlmostEqual(lab[1], 0, 1)
        self.assertAlmostEqual(delta_e2000(lab, lab), 0.0, 6)
    def test_ciede2000_reference_pair(self):  # Sharma et al. 2005 test pair 1
        self.assertAlmostEqual(delta_e2000([50.0, 2.6772, -79.7751], [50.0, 0.0, -82.7485]), 2.0425, 3)
    def test_features_solid_patch(self):
        roi = np.full((20, 20, 3), (40, 120, 200), np.uint8)  # BGR -> RGB (200,120,40)
        f = roi_features(roi)
        self.assertEqual(f["hex"], "#C87828"); self.assertEqual(f["rgb_mean"], [200.0, 120.0, 40.0])
        self.assertEqual(f["dominant_rgb"], [200, 120, 40])


class VisionQualityTests(unittest.TestCase):
    def test_detect_and_roi_colour_recovered(self):
        img = synth(); d = detect_strip(img)
        self.assertTrue(d.found); self.assertGreater(d.area_ratio, 0.05)
        w = warp_strip(img, d.quad); self.assertEqual(w.shape[:2], (720, 120))
    def test_quality_pass_and_fail(self):
        d = tempfile.mkdtemp()
        ok = analyze_image(synth(), "ph", Path(d)); self.assertTrue(ok["quality"]["passed"], ok["quality"])
        blurred = cv2.GaussianBlur(synth(), (0, 0), 12)
        r = analyze_image(blurred, "ph", Path(d)); self.assertEqual(r["status"], "quality_failed")
        glare = synth(); glare[:, :] = 255
        r = analyze_image(glare, "ph", Path(d)); self.assertEqual(r["status"], "quality_failed")
        dark = (synth() * 0.1).astype(np.uint8)
        r = analyze_image(dark, "ph", Path(d)); self.assertEqual(r["status"], "quality_failed")
    def test_no_strip(self):
        r = analyze_image(np.full((400, 400, 3), 128, np.uint8), "ph", Path(tempfile.mkdtemp()))
        self.assertEqual(r["status"], "quality_failed")


class AdapterTests(unittest.TestCase):
    def chart(self):
        steps = [{"label": f"pH {v}", "value": v, "lab": rgb_triplet_to_lab(c).tolist()}
                 for v, c in [(4, (230, 60, 40)), (7, (200, 120, 40)), (10, (40, 90, 200))]]
        return {"strip_type": "ph", "chart_id": "TESTFIXTURE", "version": "0", "test_fixture": True, "steps": steps}
    def test_matching_and_no_fake_confidence(self):
        d = Path(tempfile.mkdtemp()); (d / "chart_ph.json").write_text(json.dumps(self.chart()))
        r = analyze_image(synth((200, 120, 40)), "ph", d)
        self.assertEqual(r["status"], "ok"); self.assertEqual(r["result"]["value"], 7)
        self.assertIsNone(r["result"]["uncertainty"]); self.assertTrue(any("TEST FIXTURE" in w for w in r["warnings"]))
        self.assertTrue(any("white balance NOT applied" in w for w in r["warnings"]))
    def test_unavailable_without_chart(self):
        r = analyze_image(synth(), "ph", Path(tempfile.mkdtemp()))
        self.assertEqual(r["status"], "unavailable")
        self.assertEqual(load_adapter("drug", Path(tempfile.mkdtemp())).predict({}).status, "unavailable")
    def test_out_of_range_colour(self):
        c = self.chart(); c["max_accept_delta_e"] = 5
        res = PhChartAdapter(c).predict({"lab_mean": rgb_triplet_to_lab((10, 200, 10)).tolist()})
        self.assertEqual(res.status, "unavailable")
    def test_offline_sklearn_regression_model_and_uncalibrated_default(self):
        d = Path(tempfile.mkdtemp())
        palette = [(4.0, (230, 60, 40)), (4.5, (225, 75, 40)), (7.0, (200, 120, 40)),
                   (7.2, (195, 122, 45)), (10.0, (40, 90, 200)), (10.5, (35, 80, 210))]
        samples = [(roi_features(np.full((20, 20, 3), rgb[::-1], np.uint8)), val) for val, rgb in palette]
        out = d / "model_ph.joblib"
        bundle = train_and_save_model("ph", samples, out, task="regression", algo="extra_trees", test_fixture=True)
        self.assertEqual(bundle["validation"]["cv_folds"], 5)
        self.assertIsInstance(load_adapter("ph", d), SklearnModelAdapter)
        r = analyze_image(synth((200, 120, 40)), "ph", d)
        self.assertEqual(r["status"], "ok")
        self.assertAlmostEqual(r["result"]["value"], 7.0, delta=0.5)
        self.assertIsNone(r["result"]["uncertainty"])
        self.assertTrue(r["result"]["metadata"]["offline"])
        self.assertTrue(any("TEST FIXTURE" in w for w in r["warnings"]))
    def test_offline_sklearn_classification_and_calibrated_cv(self):
        d = Path(tempfile.mkdtemp())
        samples = [
            (roi_features(np.full((20, 20, 3), (40, 60, 230), np.uint8)), "acid"),
            (roi_features(np.full((20, 20, 3), (45, 70, 220), np.uint8)), "acid"),
            (roi_features(np.full((20, 20, 3), (40, 120, 200), np.uint8)), "neutral"),
            (roi_features(np.full((20, 20, 3), (45, 125, 195), np.uint8)), "neutral"),
            (roi_features(np.full((20, 20, 3), (200, 90, 40), np.uint8)), "base"),
            (roi_features(np.full((20, 20, 3), (210, 80, 35), np.uint8)), "base"),
        ]
        out = d / "model_ph.joblib"
        train_and_save_model("ph", samples, out, task="classification", algo="random_forest", calibrated=True)
        r = analyze_image(synth((200, 120, 40)), "ph", d)
        self.assertEqual(r["status"], "ok")
        self.assertEqual(r["result"]["value"], "neutral")
        self.assertEqual(r["result"]["uncertainty"]["type"], "cv_accuracy")


class SyncTests(unittest.TestCase):
    t0 = datetime(2026, 1, 1, 12, 0, 0)
    def rd(self, dt, src="REAL"): return {"time": self.t0 + timedelta(seconds=dt), "temperature_c": 25, "humidity_pct": 50, "lux": 400, "lux_source": src}
    def test_fresh(self): self.assertEqual(match_reading(self.t0, [self.rd(3), self.rd(-30)])["status"], "fresh")
    def test_stale(self):
        m = match_reading(self.t0, [self.rd(45)]); self.assertEqual(m["status"], "stale"); self.assertTrue(m["warnings"])
    def test_missing(self):
        m = match_reading(self.t0, []); self.assertEqual(m["status"], "missing"); self.assertIsNone(m["reading"])
    def test_simulated_light(self):
        m = match_reading(self.t0, [self.rd(1, "SIM")]); self.assertTrue(any("SIMULATED" in w for w in m["warnings"]))


class EvidenceTests(unittest.TestCase):
    def session(self):
        png = cv2.imencode(".png", synth())[1].tobytes()
        return {"is_test_session": True, "session_id": "00000000-0000-4000-8000-000000000000", "operator": "Test Operator",
                "server_time_utc": "2026-01-01T12:00:00Z", "device_id": "chromaverdict-esp32-01", "phone_model": "TEST", "app_version": "0.1.0",
                "location": {"location_id": "TEST-LAB", "lat": None, "lon": None, "accuracy_m": None},
                "why": {"purpose": "software test"}, "what": {"item": "synthetic", "strip_type": "ph", "lot": None},
                "environment": {"temperature_c": 25, "humidity_pct": 50, "lux": 420, "lux_source": "SIM", "delta_s": 2.0},
                "result": {"status": "unavailable"}, "quality": {"checks": [], "thresholds_status": "uncalibrated defaults"},
                "how": {"app_version": "0.1.0", "pipeline_version": "0.1.0", "steps_run": ["a", "b"]},
                "annex_images": [{"label": "original", "timestamp": "t", "sha256": evidence.sha256_hex(png), "png": png}],
                "hashes": [{"name": "original.png", "kind": "original", "sha256": evidence.sha256_hex(png)}], "warnings": ["w1"]}
    def test_pdf_sign_verify_and_tamper(self):
        pdf = build_report(self.session(), "https://example.invalid/verify")
        self.assertTrue(pdf.startswith(b"%PDF"))
        priv = Ed25519 = evidence.Ed25519PrivateKey.generate(); pub = evidence.public_key_pem(priv)
        sig = evidence.sign_report(pdf, priv)
        self.assertEqual(evidence.verify_report(pdf, sig, pub)["result"], "MATCH")
        t = bytearray(pdf); t[len(t) // 2] ^= 0x01
        self.assertEqual(evidence.verify_report(bytes(t), sig, pub)["result"], "NO MATCH")
        other = evidence.public_key_pem(evidence.Ed25519PrivateKey.generate())
        self.assertEqual(evidence.verify_report(pdf, sig, other)["result"], "NO MATCH")
    def test_one_pixel_changes_hash(self):
        img = synth(); a = cv2.imencode(".png", img)[1].tobytes()
        img[0, 0, 0] ^= 1; b = cv2.imencode(".png", img)[1].tobytes()
        self.assertNotEqual(evidence.sha256_hex(a), evidence.sha256_hex(b))
    def test_signature_binding_changes_with_report(self):
        s = b"png"; a = evidence.bind_operator_signature("h1", "u", s, "t"); b = evidence.bind_operator_signature("h2", "u", s, "t")
        self.assertNotEqual(a, b)


if __name__ == "__main__":
    unittest.main(verbosity=2)
