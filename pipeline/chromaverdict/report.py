"""Evidence report PDF (reportlab). WHY / WHAT / HOW, annexes, hash table, signature block,
Section 63 BSA 2023 certificate template, QR to verification page."""
from __future__ import annotations
import io
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image, PageBreak
from reportlab.graphics.barcode import qr
from reportlab.graphics.shapes import Drawing

DISCLAIMER = ("PRESUMPTIVE RESEARCH OUTPUT. This colour-strip result is an indication only and is not a substitute "
              "for confirmation by an accredited forensic laboratory.")
styles = getSampleStyleSheet()
H = ParagraphStyle("H", parent=styles["Heading2"], textColor=colors.HexColor("#0B5C6B"))
SM = ParagraphStyle("SM", parent=styles["BodyText"], fontSize=8, leading=10)
RED = ParagraphStyle("RED", parent=styles["BodyText"], textColor=colors.red, fontName="Helvetica-Bold")


def _tbl(rows, widths=None, head=True):
    t = Table([[Paragraph(str(c), SM) for c in r] for r in rows], colWidths=widths, repeatRows=1 if head else 0)
    st = [("GRID", (0, 0), (-1, -1), 0.25, colors.grey), ("VALIGN", (0, 0), (-1, -1), "TOP")]
    if head: st.append(("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E6F7FA")))
    t.setStyle(TableStyle(st)); return t


def _qr(url: str, size=32 * mm):
    w = qr.QrCodeWidget(url); b = w.getBounds()
    d = Drawing(size, size, transform=[size / (b[2] - b[0]), 0, 0, size / (b[3] - b[1]), 0, 0]); d.add(w); return d


def build_report(s: dict, verify_base_url: str) -> bytes:
    """`s` is the session evidence dict (see tests for the shape). Missing values print as 'MISSING'."""
    g = lambda d, k: ("MISSING" if d.get(k) in (None, "") else d[k])
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18*mm, rightMargin=18*mm, topMargin=16*mm, bottomMargin=16*mm,
                            title=f"CHROMAVERDICT evidence report {s['session_id']}", author="CHROMAVERDICT")
    E = []
    if s.get("is_test_session"):
        E.append(Paragraph("TEST SESSION - NOT REAL EVIDENCE", RED))
    E += [Paragraph("CHROMAVERDICT Evidence Report", styles["Title"]), Paragraph(DISCLAIMER, RED), Spacer(1, 4*mm)]
    env, loc = s.get("environment") or {}, s.get("location") or {}
    E.append(_tbl([["Session ID", s["session_id"]], ["Operator", g(s, "operator")], ["Server time (UTC)", g(s, "server_time_utc")],
                   ["Location ID", g(loc, "location_id")],
                   ["GPS", f"{g(loc,'lat')}, {g(loc,'lon')} (accuracy {g(loc,'accuracy_m')} m)"],
                   ["Address (marked: " + str(loc.get("address_source", "n/a")) + ")", g(loc, "address")],
                   ["Sensor device", g(s, "device_id")], ["Phone / app", f"{g(s,'phone_model')} / {g(s,'app_version')}"]],
                  [45*mm, 125*mm], head=False))
    E.append(Paragraph("1. WHY", H))
    w = s.get("why", {})
    E.append(_tbl([["Purpose", g(w, "purpose")], ["Case / reference no.", g(w, "case_ref")],
                   ["Requested by", g(w, "requester")], ["Legal / operational basis", g(w, "basis")]], [45*mm, 125*mm], head=False))
    E.append(Paragraph("2. WHAT", H))
    wt, r = s.get("what", {}), s.get("result") or {}
    E.append(_tbl([["Item tested", g(wt, "item")], ["Strip type / lot", f"{g(wt,'strip_type')} / {g(wt,'lot')}"],
                   ["Result status", r.get("status", "MISSING")], ["Matched / value", str(r.get("value", "n/a"))],
                   ["Confidence", "Not provided (no calibrated method)" if not r.get("uncertainty") else str(r["uncertainty"])],
                   ["Model version", r.get("model_version", "MISSING")]], [45*mm, 125*mm], head=False))
    for n, f in (s.get("features") or {}).items():
        E.append(Paragraph(f"Colour values - {n}", SM))
        E.append(_tbl([["HEX", "RGB", "HSV (deg,%,%)", "CIELAB"], [f["hex"], f["rgb_mean"], f["hsv_mean"], f["lab_mean"]]]))
    E.append(Spacer(1, 2*mm))
    E.append(_tbl([["Quality check", "Score", "Threshold", "Passed"]] +
                  [[c["name"], c["score"], c["threshold"], "yes" if c["passed"] else "NO: " + str(c["reason"])]
                   for c in (s.get("quality") or {}).get("checks", [])]))
    E.append(Paragraph(f"Quality thresholds status: {(s.get('quality') or {}).get('thresholds_status','MISSING')}", SM))
    E.append(Spacer(1, 2*mm))
    light_src = env.get("lux_source")
    E.append(_tbl([["Temp (C)", "RH (%)", "Light (lux)", "Light source", "Sync delta (s)"],
                   [g(env, "temperature_c"), g(env, "humidity_pct"), g(env, "lux"), g(env, "lux_source"), g(env, "delta_s")]]))
    if light_src in ("SIM", "HOLD"):
        E.append(Paragraph("light: SIMULATED - NOT A MEASUREMENT" if light_src == "SIM" else "light: HELD - NOT A LIVE MEASUREMENT", RED))
    E.append(Paragraph("3. HOW", H))
    hw = s.get("how", {})
    E.append(_tbl([["App version", g(hw, "app_version")], ["Pipeline version", g(hw, "pipeline_version")],
                   ["Reference chart", g(hw, "chart_id")], ["Method", g(hw, "method")],
                   ["Sensor sync window (s)", g(hw, "sync_window_s")],
                   ["Steps that ran", "; ".join(hw.get("steps_run", [])) or "MISSING"]], [45*mm, 125*mm], head=False))
    E.append(Paragraph("Warnings raised: " + (" | ".join(s.get("warnings", [])) or "none"), SM))
    E.append(Paragraph("Not corrected for temperature or humidity. No environmental correction was applied.", SM))

    E.append(PageBreak()); E.append(Paragraph("Annex A - Evidence images and screenshots", H))
    for a in s.get("annex_images", []):
        E.append(Paragraph(f"{a['label']} - {a['timestamp']} - SHA-256 {a['sha256']}", SM))
        if a.get("png"):
            E.append(Image(io.BytesIO(a["png"]), width=70*mm, height=70*mm, kind="proportional"))
    E.append(Paragraph("Annex B - Hash table", H))
    E.append(_tbl([["File", "Kind", "SHA-256"]] + [[h["name"], h["kind"], h["sha256"]] for h in s.get("hashes", [])], [50*mm, 25*mm, 95*mm]))
    E.append(Spacer(1, 4*mm))
    sg = s.get("operator_signature") or {}
    E.append(Paragraph("Operator declaration: I confirm the above is a true record of the test performed by me.", SM))
    if sg.get("png"): E.append(Image(io.BytesIO(sg["png"]), width=50*mm, height=20*mm, kind="proportional"))
    E.append(Paragraph(f"Signed by user ID {g(sg,'user_id')} at {g(sg,'signed_at')}; binding hash {g(sg,'binding_hash')}", SM))
    E.append(Spacer(1, 3*mm))
    E.append(_qr(f"{verify_base_url}?session={s['session_id']}"))
    E.append(Paragraph("Scan to verify this report (hash check only; shows no personal data or images).", SM))

    E.append(PageBreak()); E.append(Paragraph("Certificate for electronic record (to be reviewed by a lawyer)", H))
    E.append(Paragraph("Template reflecting the certificate contemplated by Section 63, Bharatiya Sakshya Adhiniyam, 2023. "
                       "Exact wording and format must be confirmed by a lawyer for the court or agency concerned.", SM))
    for line in ["I, ____________________ (name, designation), am the person in lawful control of the device and system that produced this record.",
                 "The record (session ID above; file hashes in Annex B) was produced by the CHROMAVERDICT system in regular use.",
                 "The device was operating properly, or any malfunction did not affect the record.",
                 "The information in the record reproduces data supplied to the system in the ordinary course.",
                 "Hash algorithm: SHA-256. Report hash: ____________________",
                 "Signature: ____________________   Date: ____________   Place: ____________"]:
        E.append(Paragraph(line, styles["BodyText"]))
    doc.build(E)
    return buf.getvalue()
