import logging, time
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session
from ..db import get_db
from ..config import settings
from .. import models, schemas
from ..security import (hash_password, verify_password, create_token, current_user,
                        normalize_email, create_purpose_token, decode_token_payload,
                        refresh_user)
from .. import google_auth

router = APIRouter(prefix="/auth", tags=["auth"])
log = logging.getLogger("yaadein.auth")

# Small in-process auth throttle. Serverless instances are independent, but
# this stops password guessing and reset-email abuse on a single instance
# without adding a Redis dependency. Use a shared store if running multi-node.
_AUTH_HITS: dict[str, list[float]] = {}
_FAILED_LOGINS: dict[str, list[float]] = {}


def _client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return (fwd.split(",")[0].strip() if fwd else
            (request.client.host if request.client else "unknown"))


def _hit_limit(request: Request, bucket: str, limit: int, window_seconds: int):
    key = f"{bucket}:{_client_ip(request)}"
    now = time.time()
    hits = [t for t in _AUTH_HITS.get(key, []) if now - t < window_seconds]
    if len(hits) >= limit:
        retry = max(1, int(window_seconds - (now - hits[0])))
        raise HTTPException(429, f"Too many attempts — please try again in {retry}s",
                            headers={"Retry-After": str(retry)})
    hits.append(now)
    _AUTH_HITS[key] = hits
    if len(_AUTH_HITS) > 5000:  # keep memory bounded on long-lived servers
        for k in list(_AUTH_HITS)[:1000]:
            _AUTH_HITS.pop(k, None)


def _login_key(request: Request, email: str) -> str:
    return f"{_client_ip(request)}:{normalize_email(email)}"


def _check_login_throttle(request: Request, email: str):
    key = _login_key(request, email)
    now = time.time()
    fails = [t for t in _FAILED_LOGINS.get(key, []) if now - t < 900]
    _FAILED_LOGINS[key] = fails
    if len(fails) >= 5:
        retry = max(1, int(900 - (now - fails[0])))
        raise HTTPException(429, "Too many failed login attempts — please try again later "
                                 f"(or reset your password). Retry in {retry}s.",
                            headers={"Retry-After": str(retry)})


def _record_login_failure(request: Request, email: str):
    key = _login_key(request, email)
    _FAILED_LOGINS.setdefault(key, []).append(time.time())
    if len(_FAILED_LOGINS) > 5000:
        for k in list(_FAILED_LOGINS)[:1000]:
            _FAILED_LOGINS.pop(k, None)


def _clear_login_failures(request: Request, email: str):
    _FAILED_LOGINS.pop(_login_key(request, email), None)


def user_dict(user: models.User) -> dict:
    return {"id": user.id, "email": user.email, "name": user.name,
            "email_verified": bool(user.email_verified),
            "has_password": bool(user.password_hash),
            "google_linked": bool(user.google_sub),
            "created_at": user.created_at.isoformat() if user.created_at else None}


def _auth_response(user: models.User) -> dict:
    return {"token": create_token(user.id, user.token_version or 0),
            "user": user_dict(user)}


def _find_by_email(db: Session, email: str) -> models.User | None:
    """Case-insensitive lookup so legacy mixed-case accounts still match."""
    email = normalize_email(email)
    return (db.query(models.User)
            .filter(func.lower(models.User.email) == email)
            .first())


def _send_mail(to: str, subject: str, text: str):
    try:
        from .weekly import send_email
        return send_email(to, subject, text)
    except Exception:
        log.exception("auth email failed")
        return "failed", "email error"


def _send_verification(user: models.User):
    token = create_purpose_token(user.id, "verify", user.token_version or 0, ttl_seconds=24 * 3600)
    link = f"{settings.public_web_url.rstrip('/')}/verify-email?token={token}"
    text = (f"Namaste {user.name or 'there'},\n\n"
            f"Please verify your email for Yaadein:\n{link}\n\n"
            f"If you didn't create this account, you can ignore this email.")
    status, detail = _send_mail(user.email, "Verify your Yaadein email", text)
    return status, detail, token, link


@router.post("/register")
def register(body: schemas.RegisterIn, request: Request, db: Session = Depends(get_db)):
    _hit_limit(request, "register", 30, 600)
    email = normalize_email(body.email)
    if _find_by_email(db, email):
        raise HTTPException(409, "An account with this email already exists. Log in or continue with Google.")
    user = models.User(email=email, password_hash=hash_password(body.password),
                       name=(body.name or "").strip(), email_verified=False, token_version=0)
    db.add(user); db.commit(); db.refresh(user)
    try:
        _send_verification(user)
    except Exception:
        log.exception("could not send verification email")
    return _auth_response(user)


@router.post("/login")
def login(body: schemas.LoginIn, request: Request, db: Session = Depends(get_db)):
    _check_login_throttle(request, body.email)
    user = _find_by_email(db, body.email)
    if not user:
        _record_login_failure(request, body.email)
        raise HTTPException(401, "Invalid email or password")
    if not user.password_hash:
        _record_login_failure(request, body.email)
        raise HTTPException(401, "This account was created with Google. Continue with Google, "
                                 "or set a password in Settings after signing in.")
    if not verify_password(body.password, user.password_hash):
        _record_login_failure(request, body.email)
        raise HTTPException(401, "Invalid email or password")
    _clear_login_failures(request, body.email)
    email = normalize_email(body.email)
    if user.email != email:  # migrate legacy mixed-case email on successful login
        user.email = email; db.commit(); db.refresh(user)
    return _auth_response(user)


@router.post("/refresh")
def refresh_token(user: models.User = Depends(refresh_user)):
    """Issue a fresh access token (sliding expiry, short grace after expiry)."""
    return _auth_response(user)


@router.post("/logout")
def logout(db: Session = Depends(get_db), user: models.User = Depends(current_user)):
    """Revoke this user's tokens (token version is bumped; all devices sign out)."""
    user.token_version = int(user.token_version or 0) + 1
    db.commit()
    return {"ok": True}


@router.get("/me")
def me(user: models.User = Depends(current_user)):
    return user_dict(user)


@router.patch("/me")
def update_me(body: schemas.ProfileUpdateIn, db: Session = Depends(get_db),
              user: models.User = Depends(current_user)):
    user.name = body.name.strip()
    db.commit(); db.refresh(user)
    return user_dict(user)


def _google_claims(credential: str) -> dict:
    try:
        claims = google_auth.verify_google_id_token(credential)
    except Exception as e:
        log.warning("Google verify failed: %s", e)
        raise HTTPException(401, "Google sign-in could not be verified")
    if not claims.get("email_verified"):
        raise HTTPException(401, "Google email is not verified")
    if not claims.get("sub") or not claims.get("email"):
        raise HTTPException(401, "Google token is missing account information")
    return claims


@router.post("/google")
def google_login(body: schemas.GoogleLoginIn, request: Request, db: Session = Depends(get_db)):
    """Sign in with Google. Never silently links to an unverified password account."""
    _hit_limit(request, "google", 120, 60)
    claims = _google_claims(body.credential)
    sub = str(claims["sub"])
    email = normalize_email(claims.get("email"))
    name = (claims.get("name") or "").strip()

    user = db.query(models.User).filter_by(google_sub=sub).first()
    if user:
        if not user.name and name:
            user.name = name
        if not user.email_verified:
            user.email_verified = True
        if user.email != email:
            existing_email = _find_by_email(db, email)
            if existing_email and existing_email.id != user.id:
                raise HTTPException(409, {
                    "code": "email_in_use",
                    "message": "This Google email belongs to another Yaadein account."})
            user.email = email
        db.commit(); db.refresh(user)
        return _auth_response(user)

    existing = _find_by_email(db, email)
    if existing:
        if existing.google_sub and existing.google_sub != sub:
            raise HTTPException(409, {
                "code": "google_mismatch",
                "message": "This email is already linked to a different Google account."})
        raise HTTPException(409, {
            "code": "link_required",
            "message": "An account with this email already exists. Log in with your password, "
                       "then connect Google in Settings."})

    user = models.User(email=email, password_hash="",
                       name=name or email.split("@")[0],
                       email_verified=True, google_sub=sub, token_version=0)
    db.add(user); db.commit(); db.refresh(user)
    return _auth_response(user)


@router.post("/google/link")
def google_link(body: schemas.GoogleLoginIn, db: Session = Depends(get_db),
                user: models.User = Depends(current_user)):
    """Explicitly connect Google to an already signed-in account."""
    claims = _google_claims(body.credential)
    sub = str(claims["sub"])
    email = normalize_email(claims.get("email"))
    if email != normalize_email(user.email):
        raise HTTPException(400, "Sign in with the Google account that uses this email address.")
    other = db.query(models.User).filter_by(google_sub=sub).first()
    if other and other.id != user.id:
        raise HTTPException(409, "That Google account is already linked to another Yaadein account.")
    if user.google_sub and user.google_sub != sub:
        raise HTTPException(409, "Another Google account is already connected. Disconnect it first.")
    user.google_sub = sub
    user.email_verified = True
    db.commit(); db.refresh(user)
    return user_dict(user)


@router.post("/google/unlink")
def google_unlink(db: Session = Depends(get_db), user: models.User = Depends(current_user)):
    if not user.password_hash:
        raise HTTPException(409, "Set a password first so you don't lose access to your stories.")
    user.google_sub = None
    db.commit(); db.refresh(user)
    return user_dict(user)


@router.post("/set-password")
def set_password(body: schemas.SetPasswordIn, db: Session = Depends(get_db),
                 user: models.User = Depends(current_user)):
    """Set a password for a Google-only account, or change an existing password."""
    if user.password_hash:
        if not body.current_password or not verify_password(body.current_password, user.password_hash):
            raise HTTPException(400, "Current password is incorrect")
    user.password_hash = hash_password(body.password)
    user.token_version = int(user.token_version or 0) + 1
    db.commit(); db.refresh(user)
    return _auth_response(user)


@router.post("/forgot-password")
def forgot_password(body: schemas.ForgotPasswordIn, request: Request,
                    db: Session = Depends(get_db)):
    _hit_limit(request, "forgot-password", 10, 600)
    user = _find_by_email(db, body.email)
    out = {"ok": True, "message": "If an account exists for that email, a reset link has been sent."}
    if not user:
        return out
    token = create_purpose_token(user.id, "reset", user.token_version or 0, ttl_seconds=1800)
    link = f"{settings.public_web_url.rstrip('/')}/reset-password?token={token}"
    text = (f"Namaste {user.name or 'there'},\n\n"
            f"Reset your Yaadein password (link valid for 30 minutes):\n{link}\n\n"
            f"If you didn't ask for this, you can ignore this email.")
    status, _detail = _send_mail(user.email, "Reset your Yaadein password", text)
    if status == "mock_logged" and not settings.is_production:
        out["dev_reset_url"] = link  # local/mock mode convenience only
    return out


@router.post("/reset-password")
def reset_password(body: schemas.ResetPasswordIn, request: Request,
                   db: Session = Depends(get_db)):
    _hit_limit(request, "reset-password", 30, 600)
    data = decode_token_payload(body.token)
    if data.get("typ") != "reset":
        raise HTTPException(400, "This password reset link is invalid")
    user = db.get(models.User, data.get("sub"))
    if not user or int(data.get("ver", 0)) != int(user.token_version or 0):
        raise HTTPException(400, "This password reset link has expired or was already used")
    user.password_hash = hash_password(body.password)
    user.email_verified = True
    user.token_version = int(user.token_version or 0) + 1
    db.commit(); db.refresh(user)
    return _auth_response(user)


@router.post("/resend-verification")
def resend_verification(request: Request, db: Session = Depends(get_db),
                        user: models.User = Depends(current_user)):
    if user.email_verified:
        return {"ok": True, "already_verified": True}
    _hit_limit(request, f"resend-verification:{user.id}", 5, 600)
    status, detail, _token, _link = _send_verification(user)
    out = {"ok": True, "already_verified": False, "delivery": status}
    if status == "mock_logged" and not settings.is_production:
        out["verification_url"] = _link
    return out


@router.post("/verify-email")
def verify_email(body: schemas.TokenIn, db: Session = Depends(get_db)):
    data = decode_token_payload(body.token)
    if data.get("typ") != "verify":
        raise HTTPException(400, "This verification link is invalid")
    user = db.get(models.User, data.get("sub"))
    if not user or int(data.get("ver", 0)) != int(user.token_version or 0):
        raise HTTPException(400, "This verification link has expired")
    user.email_verified = True
    db.commit(); db.refresh(user)
    return user_dict(user)
