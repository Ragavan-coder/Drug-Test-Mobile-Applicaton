"""FastAPI service. Auth: caller's Supabase JWT is validated against Supabase Auth (no secret needed here).
Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SIGNING_KEY_PATH (Ed25519 PEM, server only), VERIFY_BASE_URL, DATA_DIR."""
from __future__ import annotations
import json, os, urllib.request
from pathlib import Path
import cv2, numpy as np
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import Response
from .analyze import analyze_image
from .report import build_report
from .evidence import sign_report, load_private_key_pem, sha256_hex, bind_operator_signature

app = FastAPI(title="CHROMAVERDICT pipeline")
DATA_DIR = Path(os.environ.get("DATA_DIR", "data"))
MAX_BYTES = 15 * 1024 * 1024


def _user(authorization: str | None) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "missing bearer token")
    req = urllib.request.Request(os.environ["SUPABASE_URL"] + "/auth/v1/user", headers={
        "Authorization": authorization, "apikey": os.environ["SUPABASE_PUBLISHABLE_KEY"]})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return json.loads(r.read())
    except Exception:
        raise HTTPException(401, "invalid token")


@app.get("/health")
def health(): return {"ok": True}


@app.post("/analyze")
async def analyze(image: UploadFile = File(...), strip_type: str = Form(...), authorization: str | None = Header(None)):
    _user(authorization)
    if not strip_type.isalnum() or len(strip_type) > 32:
        raise HTTPException(422, "invalid strip_type")
    raw = await image.read()
    if len(raw) > MAX_BYTES: raise HTTPException(413, "image too large")
    img = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    if img is None: raise HTTPException(422, "not a decodable image")
    out = analyze_image(img, strip_type, DATA_DIR)
    out["upload_sha256"] = sha256_hex(raw)
    return out


@app.post("/report")
async def report(payload: dict, authorization: str | None = Header(None)):
    """payload: session evidence dict. Annex PNGs are base64 in `png_b64`; decoded here. Returns signed PDF + signature headers."""
    import base64
    u = _user(authorization)
    for a in payload.get("annex_images", []):
        if a.get("png_b64"): a["png"] = base64.b64decode(a.pop("png_b64"))
    sg = payload.get("operator_signature") or {}
    if sg.get("png_b64"): sg["png"] = base64.b64decode(sg.pop("png_b64"))
    if sg.get("user_id") not in (None, u["id"]): raise HTTPException(403, "signature user mismatch")
    if not (sg.get("png") and payload.get("manifest_sha256") and sg.get("signed_at")):
        raise HTTPException(422, "operator signature, signed_at and manifest_sha256 required")
    sg["user_id"] = u["id"]
    # Operator signature is bound to the evidence MANIFEST hash (all file hashes + result + why), because the
    # final PDF hash cannot be printed inside the PDF. The PDF hash is then signed server-side.
    sg["binding_hash"] = bind_operator_signature(payload["manifest_sha256"], u["id"], sg["png"], sg["signed_at"])
    payload["operator_signature"] = sg
    pdf = build_report(payload, os.environ["VERIFY_BASE_URL"])
    key = load_private_key_pem(Path(os.environ["SIGNING_KEY_PATH"]).read_bytes())
    sig = sign_report(pdf, key)
    return Response(pdf, media_type="application/pdf", headers={
        "X-Report-SHA256": sig["pdf_sha256"], "X-Signed-At": sig["signed_at"], "X-Signature": sig["signature_hex"], "X-Binding-Hash": sg["binding_hash"]})
