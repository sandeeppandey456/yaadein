import json, os
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..db import get_db
from .. import models, schemas
from ..security import current_user

router = APIRouter(tags=["prompts"])
BANK_PATH = os.path.join(os.path.dirname(__file__), "..", "prompt_bank.json")

def seed_prompts(db: Session):
    if db.query(models.Prompt).count():
        return
    for p in json.load(open(BANK_PATH, encoding="utf-8")):
        db.add(models.Prompt(**p))
    db.commit()

def prompt_dict(p): return {"id": p.id, "slug": p.slug, "stage": p.stage,
    "question_en": p.question_en, "question_hi": p.question_hi, "follow_ups": p.follow_ups}

@router.get("/prompts")
def list_prompts(stage: str | None = None, db: Session = Depends(get_db)):
    q = db.query(models.Prompt)
    if stage: q = q.filter_by(stage=stage)
    return [prompt_dict(p) for p in q.order_by(models.Prompt.stage, models.Prompt.sort_order)]

@router.get("/prompts/stages")
def stages(db: Session = Depends(get_db)):
    rows = db.query(models.Prompt.stage).distinct().all()
    return [r[0] for r in rows]

@router.get("/prompts/next")
def next_prompt(storyteller_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    """Guided journey: first prompt (in stage order) the storyteller has not answered yet."""
    done = {s.prompt_id for s in db.query(models.PromptSession)
            .filter_by(storyteller_id=storyteller_id, status="chapter_created")}
    stage_order = ["childhood","family","school","youth","work","love","struggles","turning_points","wisdom"]
    prompts = sorted(db.query(models.Prompt).all(),
                     key=lambda p: (stage_order.index(p.stage) if p.stage in stage_order else 99, p.sort_order))
    for p in prompts:
        if p.id not in done:
            return prompt_dict(p)
    return {"complete": True, "message": "Every guided question answered — time to shape the book."}

@router.post("/prompt-sessions")
def start_session(body: schemas.SessionIn, db: Session = Depends(get_db), user=Depends(current_user)):
    s = models.PromptSession(storyteller_id=body.storyteller_id, prompt_id=body.prompt_id)
    db.add(s); db.commit(); db.refresh(s)
    return {"id": s.id, "status": s.status}
