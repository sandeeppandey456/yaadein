import json, os
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..db import get_db
from .. import models, schemas
from ..security import current_user

router = APIRouter(tags=["prompts"])
BANK_PATH = os.path.join(os.path.dirname(__file__), "..", "prompt_bank.json")

STAGE_ORDER = ["childhood","family","school","youth","work","love","struggles","turning_points","wisdom"]
LANGUAGES = {"en": "English", "hi": "हिन्दी", "ta": "தமிழ்", "te": "తెలుగు", "bn": "বাংলা", "mr": "मराठी"}

def seed_prompts(db: Session):
    """Insert new prompts and backfill translations on existing rows."""
    existing = {p.slug: p for p in db.query(models.Prompt).all()}
    for p in json.load(open(BANK_PATH, encoding="utf-8")):
        row = existing.get(p["slug"])
        if row is None:
            db.add(models.Prompt(**p))
        elif p.get("translations") and not row.translations:
            row.translations = p["translations"]
    db.commit()

def prompt_dict(p, language=None):
    translations = p.translations or {}
    question = p.question_en
    if language == "hi": question = p.question_hi or question
    elif language: question = translations.get(language) or question
    return {"id": p.id, "slug": p.slug, "stage": p.stage, "question": question,
            "question_en": p.question_en, "question_hi": p.question_hi,
            "translations": translations, "follow_ups": p.follow_ups}

@router.get("/languages")
def languages(): return [{"code": k, "label": v} for k, v in LANGUAGES.items()]

@router.get("/prompts")
def list_prompts(stage: str | None = None, language: str | None = None, db: Session = Depends(get_db)):
    q = db.query(models.Prompt)
    if stage: q = q.filter_by(stage=stage)
    return [prompt_dict(p, language) for p in q.order_by(models.Prompt.stage, models.Prompt.sort_order)]

@router.get("/prompts/stages")
def stages(db: Session = Depends(get_db)):
    rows = db.query(models.Prompt.stage).distinct().all()
    return [r[0] for r in rows]

@router.get("/prompts/next")
def next_prompt(storyteller_id: str, language: str = "en", db: Session = Depends(get_db), user=Depends(current_user)):
    """Next question: unanswered family-suggested questions first
    ("Priya wants to know: ..."), then the guided bank, skipping answered."""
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
def start_session(body: schemas.SessionIn, db: Session = Depends(get_db), user=Depends(current_user)):
    from .stories import own_storyteller
    own_storyteller(db, user, body.storyteller_id)
    s = models.PromptSession(storyteller_id=body.storyteller_id, prompt_id=body.prompt_id)
    db.add(s); db.commit(); db.refresh(s)
    return {"id": s.id, "status": s.status}
