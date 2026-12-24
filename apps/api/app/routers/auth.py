from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..db import get_db
from .. import models, schemas
from ..security import hash_password, verify_password, create_token, current_user
from .. import google_auth

router = APIRouter(prefix="/auth", tags=["auth"])

@router.post("/register")
def register(body: schemas.RegisterIn, db: Session = Depends(get_db)):
    if db.query(models.User).filter_by(email=body.email).first():
        raise HTTPException(409, "Email already registered")
    user = models.User(email=body.email, password_hash=hash_password(body.password), name=body.name)
    db.add(user); db.commit(); db.refresh(user)
    return {"token": create_token(user.id), "user": {"id": user.id, "email": user.email, "name": user.name}}

@router.post("/login")
def login(body: schemas.LoginIn, db: Session = Depends(get_db)):
    user = db.query(models.User).filter_by(email=body.email).first()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Invalid email or password")
    return {"token": create_token(user.id), "user": {"id": user.id, "email": user.email, "name": user.name}}

@router.get("/me")
def me(user: models.User = Depends(current_user)):
    return {"id": user.id, "email": user.email, "name": user.name}

@router.post("/google")
def google_login(body: schemas.GoogleLoginIn, db: Session = Depends(get_db)):
    """Sign in with Google: verify the ID token, create or link the user by
    Google `sub` (falling back to a verified email match), return our JWT."""
    try:
        claims = google_auth.verify_google_id_token(body.credential)
    except Exception as e:
        import logging; logging.getLogger(__name__).warning("Google verify failed: %s", e)
        raise HTTPException(401, "Google sign-in could not be verified")
    email = (claims.get("email") or "").lower()
    if claims.get("email_verified") in (False, "false"):
        raise HTTPException(401, "Google email is not verified")
    user = db.query(models.User).filter_by(google_sub=claims["sub"]).first()
    if not user and email:
        user = db.query(models.User).filter_by(email=email).first()
    if user:
        user.google_sub = claims["sub"]
        if not user.name:
            user.name = claims.get("name", "")
    else:
        user = models.User(email=email, password_hash="", name=claims.get("name", ""),
                           google_sub=claims["sub"])
        db.add(user)
    db.commit(); db.refresh(user)
    return {"token": create_token(user.id),
            "user": {"id": user.id, "email": user.email, "name": user.name}}
