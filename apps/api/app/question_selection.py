"""Which question to ask next: family-suggested questions first
("Priya wants to know: ..."), then the guided prompt bank, always
skipping questions the storyteller has already answered."""
from datetime import datetime, timezone
from sqlalchemy import or_
from . import models

STAGE_ORDER = ["childhood", "family", "school", "youth", "work", "love",
               "struggles", "turning_points", "wisdom"]

def answered_prompt_ids(db, storyteller_id):
    """A prompt counts as answered if a chapter exists for it OR a prompt
    session reached chapter_created (covers older rows)."""
    done = {c.prompt_id for c in db.query(models.Chapter)
            .filter_by(storyteller_id=storyteller_id) if c.prompt_id}
    done |= {s.prompt_id for s in db.query(models.PromptSession)
             .filter_by(storyteller_id=storyteller_id, status="chapter_created")}
    return done

def next_bank_prompt(db, storyteller_id):
    done = answered_prompt_ids(db, storyteller_id)
    st = db.get(models.Storyteller, storyteller_id)
    owner_id = st.owner_id if st else None
    q = db.query(models.Prompt)
    if owner_id:
        q = q.filter(or_(models.Prompt.owner_id.is_(None), models.Prompt.owner_id == owner_id))
    else:
        q = q.filter(models.Prompt.owner_id.is_(None))
    prompts = sorted(q.all(),
                     key=lambda p: (STAGE_ORDER.index(p.stage) if p.stage in STAGE_ORDER else 99,
                                    p.sort_order))
    return next((p for p in prompts if p.id not in done), None)

def asker_name(db, fq):
    asker = db.get(models.User, fq.asked_by_user_id)
    name = (asker.name or "").strip() if asker else ""
    if not name and asker and asker.email:
        name = asker.email.split("@")[0].replace(".", " ").title()
    return name or "Your family"

def open_family_question(db, storyteller_id):
    """Oldest unanswered family question for any book of this storyteller.
    'asked' ones are re-offered only if nothing fresher is open."""
    book_ids = [b.id for b in db.query(models.Book).filter_by(storyteller_id=storyteller_id)]
    if not book_ids:
        return None
    base = (db.query(models.FamilyQuestion)
            .filter(models.FamilyQuestion.book_id.in_(book_ids))
            .order_by(models.FamilyQuestion.created_at))
    return (base.filter_by(status="open").first()
            or base.filter_by(status="asked").first())

def family_question_text(db, fq):
    return f"{asker_name(db, fq)} wants to know: {fq.question}"

def next_question(db, storyteller_id, language="en", mark_asked=False):
    """Returns dict: {kind: family|prompt|complete, question, prompt,
    family_question, asked_by} — family questions take priority."""
    fq = open_family_question(db, storyteller_id)
    if fq:
        if mark_asked and fq.status == "open":
            fq.status = "asked"
            fq.asked_at = datetime.now(timezone.utc)
            db.commit()
        return {"kind": "family", "question": family_question_text(db, fq),
                "prompt": None, "family_question": fq,
                "asked_by": asker_name(db, fq)}
    p = next_bank_prompt(db, storyteller_id)
    if p:
        from .routers.weekly import question_for  # localised bank question
        return {"kind": "prompt", "question": question_for(p, language),
                "prompt": p, "family_question": None, "asked_by": None}
    return {"kind": "complete", "question": "", "prompt": None,
            "family_question": None, "asked_by": None}

def mark_family_answered(db, family_question_id, chapter_id):
    if not family_question_id:
        return
    fq = db.get(models.FamilyQuestion, family_question_id)
    if fq and fq.status != "answered":
        fq.status = "answered"
        fq.answered_chapter_id = chapter_id
        db.commit()
