"""HMAC-SHA256 signature verification for incoming ERP webhooks."""
import hashlib
import hmac


def verify_signature(body: bytes, signature: str, secret: str) -> bool:
    """Return True if signature matches HMAC-SHA256 of body with secret.

    Expected format: "sha256=<hex_digest>"
    """
    if not signature.startswith("sha256="):
        return False
    expected_hex = signature[len("sha256="):]
    computed = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(computed, expected_hex)
