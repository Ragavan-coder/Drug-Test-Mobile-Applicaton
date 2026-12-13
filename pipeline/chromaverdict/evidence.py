"""SHA-256 hashing, signature binding, server-side Ed25519 signing and verification."""
from __future__ import annotations
import hashlib, json
from datetime import datetime, timezone
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from cryptography.hazmat.primitives import serialization
from cryptography.exceptions import InvalidSignature


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def bind_operator_signature(report_hash: str, user_id: str, signature_png: bytes, signed_at_iso: str) -> str:
    """Hash that ties the on-screen signature, operator and time to the exact report content."""
    payload = json.dumps({"report_hash": report_hash, "user_id": user_id,
                          "signature_sha256": sha256_hex(signature_png), "signed_at": signed_at_iso},
                         sort_keys=True, separators=(",", ":")).encode()
    return sha256_hex(payload)


def load_private_key_pem(pem: bytes) -> Ed25519PrivateKey:
    k = serialization.load_pem_private_key(pem, password=None)
    if not isinstance(k, Ed25519PrivateKey):
        raise ValueError("signing key must be Ed25519")
    return k


def public_key_pem(priv: Ed25519PrivateKey) -> bytes:
    return priv.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)


def sign_report(pdf_bytes: bytes, priv: Ed25519PrivateKey) -> dict:
    h = sha256_hex(pdf_bytes)
    ts = datetime.now(timezone.utc).isoformat()
    msg = f"{h}|{ts}".encode()
    return {"pdf_sha256": h, "signed_at": ts, "algorithm": "Ed25519", "signature_hex": priv.sign(msg).hex()}


def verify_report(pdf_bytes: bytes, sig: dict, pub_pem: bytes) -> dict:
    h = sha256_hex(pdf_bytes)
    if h != sig["pdf_sha256"]:
        return {"result": "NO MATCH", "reason": "document hash differs from signed hash"}
    pub = serialization.load_pem_public_key(pub_pem)
    assert isinstance(pub, Ed25519PublicKey)
    try:
        pub.verify(bytes.fromhex(sig["signature_hex"]), f"{h}|{sig['signed_at']}".encode())
    except InvalidSignature:
        return {"result": "NO MATCH", "reason": "signature invalid"}
    return {"result": "MATCH", "signed_at": sig["signed_at"]}
