import json
import os
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..db import get_db
from .. import models, schemas
from ..security import current_user

router = APIRouter(tags=["prompts"])
BANK_PATH = os.path.join(os.path.dirname(__file__), "..", "prompt_bank.json")

STAGE_ORDER = ["childhood", "family", "school", "youth", "work", "love", "struggles", "turning_points", "wisdom"]
LANGUAGES = {"en": "English", "hi": "हिंदी", "ta": "தமிழ்", "te": "తెలుగు", "bn": "বাংলা", "mr": "मराठी"}
CUSTOM_FOLLOW_UPS = [
    "What happened next?",
    "How did that feel at the time?",
    "Who else was part of this memory?",
]


def seed_prompts(db: Session):
    """Insert new built-in prompts and backfill translations on existing rows."""
    existing = {p.slug: p for p in db.query(models.Prompt).all()}
    with open(BANK_PATH, encoding="utf-8") as f:
        bank = json.load(f)
    for p in bank:
        row = existing.get(p["slug"])
        if row is None:
            db.add(models.Prompt(**p))
        elif p.get("translations") and not row.translations:
            row.translations = p["translations"]
    db.commit()


def prompt_dict(p, language=None):
    translations = p.translations or {}
    question = p.question_en
    if language == "hi":
        question = p.question_hi or question
    elif language and language != "en":
        question = translations.get(language) or question
    return {
        "id": p.id, "slug": p.slug, "stage": p.stage, "question": question,
        "question_en": p.question_en, "question_hi": p.question_hi,
        "translations": translations, "follow_ups": p.follow_ups,
        "is_custom": bool(p.owner_id), "sort_order": p.sort_order,
    }


def prompt_accessible_to(p, user_id):
    """Built-in prompts are public; custom prompts are private to their author."""
    return p is not None and (p.owner_id is None or p.owner_id == user_id)


def _normalize_question(text: str) -> str:
    return " ".join((text or "").split()).strip()


@router.get("/languages")
def languages():
    return [{"code": k, "label": v} for k, v in LANGUAGES.items()]


@router.get("/prompts")
def list_prompts(stage: str | None = None, language: str | None = None,
                 db: Session = Depends(get_db)):
    """Built-in guided questions (custom account questions use /prompts/mine)."""
    q = db.query(models.Prompt).filter(models.Prompt.owner_id.is_(None))
    if stage:
        q = q.filter_by(stage=stage)
    return [prompt_dict(p, language) for p in q.order_by(models.Prompt.stage, models.Prompt.sort_order)]


@router.get("/prompts/stages")
def stages(db: Session = Depends(get_db)):
    rows = (db.query(models.Prompt.stage).filter(models.Prompt.owner_id.is_(None))
            .distinct().all())
    return [r[0] for r in rows]


@router.get("/prompts/mine")
def list_my_prompts(stage: str | None = None, language: str | None = None,
                    db: Session = Depends(get_db), user=Depends(current_user)):
    q = db.query(models.Prompt).filter(models.Prompt.owner_id == user.id)
    if stage:
        q = q.filter_by(stage=stage)
    return [prompt_dict(p, language) for p in q.order_by(models.Prompt.sort_order, models.Prompt.slug)]


@router.post("/prompts/mine")
def create_custom_prompt(body: schemas.CustomPromptIn, db: Session = Depends(get_db),
                         user=Depends(current_user)):
    question = _normalize_question(body.question)
    if len(question) < 3:
        raise HTTPException(422, "Question must be at least 3 characters")
    if body.stage not in STAGE_ORDER:
        raise HTTPException(400, "Please choose a valid journey section")
    question_hi = _normalize_question(body.question_hi)
    existing = (db.query(models.Prompt)
                .filter(models.Prompt.owner_id == user.id,
                        models.Prompt.stage == body.stage,
                        func.lower(models.Prompt.question_en) == question.lower())
                .first())
    if existing:
        normalized_hi = question_hi
        if normalized_hi and not existing.question_hi:
            existing.question_hi = normalized_hi
            db.commit()
            db.refresh(existing)
        return prompt_dict(existing, body.language)
    max_order = (db.query(func.max(models.Prompt.sort_order))
                 .filter_by(stage=body.stage).scalar())
    p = models.Prompt(
        slug=f"custom-{uuid4().hex[:16]}", owner_id=user.id, stage=body.stage,
        question_en=question, question_hi=question_hi,
        follow_ups=list(CUSTOM_FOLLOW_UPS), translations={},
        sort_order=(max_order if max_order is not None else 0) + 1,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    return prompt_dict(p, body.language)


def _own_custom_prompt(db: Session, user, prompt_id: str):
    p = db.get(models.Prompt, prompt_id)
    if not p or p.owner_id != user.id:
        raise HTTPException(404, "Your question was not found")
    return p


@router.patch("/prompts/mine/{prompt_id}")
def update_custom_prompt(prompt_id: str, body: schemas.CustomPromptUpdateIn,
                         db: Session = Depends(get_db), user=Depends(current_user)):
    p = _own_custom_prompt(db, user, prompt_id)
    target_stage = body.stage or p.stage
    if body.stage is not None and body.stage not in STAGE_ORDER:
        raise HTTPException(400, "Please choose a valid journey section")
    new_question = p.question_en
    if body.question is not None:
        new_question = _normalize_question(body.question)
        if len(new_question) < 3:
            raise HTTPException(422, "Question must be at least 3 characters")
    if body.question is not None or body.stage is not None:
        duplicate = (db.query(models.Prompt)
                     .filter(models.Prompt.owner_id == user.id,
                             models.Prompt.id != p.id,
                             models.Prompt.stage == target_stage,
                             func.lower(models.Prompt.question_en) == new_question.lower())
                     .first())
        if duplicate:
            raise HTTPException(409, "You already have that question in this section")
    p.stage = target_stage
    p.question_en = new_question
    if body.question_hi is not None:
        p.question_hi = _normalize_question(body.question_hi)
    db.commit()
    db.refresh(p)
    return prompt_dict(p, body.language)


@router.delete("/prompts/mine/{prompt_id}")
def delete_custom_prompt(prompt_id: str, db: Session = Depends(get_db),
                         user=Depends(current_user)):
    p = _own_custom_prompt(db, user, prompt_id)
    used = (db.query(models.Recording).filter_by(prompt_id=p.id).first()
            or db.query(models.Chapter).filter_by(prompt_id=p.id).first())
    if used:
        raise HTTPException(409, "This question already has a saved answer, so it can't be deleted.")
    db.query(models.PromptSession).filter_by(prompt_id=p.id).delete()
    db.delete(p)
    db.commit()
    return {"deleted": True}


@router.get("/prompts/next")
def next_prompt(storyteller_id: str, language: str = "en", db: Session = Depends(get_db),
                user=Depends(current_user)):
    """Next question: unanswered family-suggested questions first
    ("Priya wants to know: ..."), then the guided bank (including the
    owner's own custom questions), skipping answered ones."""
    from .stories import own_storyteller
    from ..question_selection import next_question
    st = own_storyteller(db, user, storyteller_id)
    sel = next_question(db, st.id, language=language or st.language or "en")
    if sel["kind"] == "complete":
        return {"complete": True, "message": "Every guided question answered — time to shape the book."}
    if sel["kind"] == "family":
        fq = sel["family_question"]
        return {"kind": "family", "id": None, "family_question_id": fq.id,
                "asked_by": sel["asked_by"], "question": sel["question"],
                "question_en": sel["question"], "stage": "family", "follow_ups": []}
    return {"kind": "prompt", **prompt_dict(sel["prompt"], language)}


@router.post("/prompt-sessions")
def start_session(body: schemas.SessionIn, db: Session = Depends(get_db),
                  user=Depends(current_user)):
    from .stories import own_storyteller
    own_storyteller(db, user, body.storyteller_id)
    p = db.get(models.Prompt, body.prompt_id)
    if not prompt_accessible_to(p, user.id):
        raise HTTPException(404, "Question not found")
    s = models.PromptSession(storyteller_id=body.storyteller_id, prompt_id=body.prompt_id)
    db.add(s)
    db.commit()
    db.refresh(s)
    return {"id": s.id, "status": s.status}
