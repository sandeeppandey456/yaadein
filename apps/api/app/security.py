import base64, hashlib, hmac, json, os, secrets, time
from fastapi import Depends, HTTPException, Header
from sqlalchemy.orm import Session
from .config import settings
from .db import get_db
from . import models

def normalize_email(email: str | None) -> str:
    """Single canonical form for every email we store or compare.
    Google returns lowercase addresses; email/password auth must behave the same
    or the same person ends up with two accounts."""
    return (email or "").strip().lower()

def hash_password(pw: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, 200_000)
    return base64.b64encode(salt).decode() + "$" + base64.b64encode(dk).decode()

def verify_password(pw: str, stored: str) -> bool:
    try:
        salt_b64, dk_b64 = stored.split("$")
        dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), base64.b64decode(salt_b64), 200_000)
        return hmac.compare_digest(base64.b64encode(dk).decode(), dk_b64)
    except Exception:
        return False

def _b64(b: bytes) -> str: return base64.urlsafe_b64encode(b).rstrip(b"=").decode()

def _unb64(s: str) -> bytes: return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))

def _sign(data: str) -> str:
    return _b64(hmac.new(settings.jwt_secret.encode(), data.encode(), hashlib.sha256).digest())

def _make_token(payload: dict, ttl_seconds: int) -> str:
    header = _b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload = {**payload, "iat": int(time.time()), "exp": int(time.time()) + ttl_seconds}
    body = _b64(json.dumps(payload).encode())
    return f"{header}.{body}.{_sign(f'{header}.{body}')}"

def create_token(user_id: str, token_version: int = 0, ttl_seconds: int = 30 * 24 * 3600) -> str:
    return _make_token({"sub": user_id, "ver": token_version, "typ": "access"}, ttl_seconds)

def create_purpose_token(user_id: str, purpose: str, token_version: int = 0,
                         ttl_seconds: int = 3600) -> str:
    """Short-lived signed token for password reset / email verification.
    It carries the user's current token_version, so a password reset invalidates it."""
    return _make_token({"sub": user_id, "ver": token_version, "typ": purpose}, ttl_seconds)

def decode_token_payload(token: str, allow_expired_seconds: int = 0) -> dict:
    try:
        header, payload, sig = token.split(".")
        expected = _sign(f"{header}.{payload}")
        if not hmac.compare_digest(sig, expected): raise ValueError("bad sig")
        head = json.loads(_unb64(header))
        if head.get("alg") != "HS256": raise ValueError("bad alg")
        data = json.loads(_unb64(payload))
        if data.get("exp", 0) < time.time() - max(0, allow_expired_seconds):
            raise ValueError("expired")
        return data
    except Exception:
        raise HTTPException(401, "Invalid or expired token")

def decode_token(token: str) -> str:
    data = decode_token_payload(token)
    if data.get("typ") != "access":
        raise HTTPException(401, "Invalid token type")
    return data["sub"]

def _user_from_auth_header(authorization: str, db: Session,
                           allow_expired_seconds: int = 0) -> models.User:
    if not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Missing bearer token")
    data = decode_token_payload(authorization[7:],
                                allow_expired_seconds=allow_expired_seconds)
    if data.get("typ") != "access":
        raise HTTPException(401, "Invalid token type")
    user = db.get(models.User, data["sub"])
    if not user or int(data.get("ver", 0)) != int(user.token_version or 0):
        raise HTTPException(401, "Session expired — please log in again")
    return user

def current_user(authorization: str = Header(default=""), db: Session = Depends(get_db)) -> models.User:
    return _user_from_auth_header(authorization, db)

def refresh_user(authorization: str = Header(default=""), db: Session = Depends(get_db)) -> models.User:
    """Allow a short grace period after access-token expiry so a device that
    was offline can still slide its session forward. Token version is checked,
    so logout/password reset still revokes it immediately."""
    return _user_from_auth_header(authorization, db,
                                  allow_expired_seconds=settings.refresh_grace_seconds)
