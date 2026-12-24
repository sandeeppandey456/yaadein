from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..db import get_db
from .. import models, schemas
from ..security import hash_password, verify_password, create_token, current_user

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
