"""Weekly prompt delivery: one gentle question a week, by email and/or WhatsApp.

Scheduler-ready: call POST /weekly-prompts/run from cron / a platform scheduler
(e.g. weekly), or `python -m app.weekly_job` in a worker. Without SMTP config,
email delivery is logged as mock (status=mock_logged) so the flow is testable
with zero keys. WhatsApp uses a wa.me deep link (no unofficial automation).
"""
import logging, smtplib, urllib.parse
from datetime import datetime, timezone, timedelta
from email.message import EmailMessage
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..config import settings
from ..db import get_db
from .. import models, schemas
from ..security import current_user
from .prompts import prompt_dict, STAGE_ORDER
from .stories import own_storyteller

log = logging.getLogger("yaadein.weekly")
router = APIRouter(tags=["weekly-prompts"])

def question_for(prompt, language):
    if language == "hi":
        return prompt.question_hi or prompt.question_en
    return (prompt.translations or {}).get(language) or prompt.question_en

def next_prompt_for(db, storyteller_id):
    """Next unanswered bank prompt (family questions handled by
    question_selection.next_question, which callers should prefer)."""
    from ..question_selection import next_bank_prompt
    return next_bank_prompt(db, storyteller_id)

def message_text(st, prompt, language, question=None):
    q = question or question_for(prompt, language)
    link = f"{settings.public_web_url.rstrip('/')}/record?prompt={urllib.parse.quote(q)}"
    return (f"Namaste {st.display_name} 🙏 This week's Yaadein question:\n\n“{q}”\n\n"
            f"Tap to record your story (2–5 minutes is perfect): {link}\n\n— Yaadein, your life in your voice")

def whatsapp_link(phone, text):
    digits = "".join(ch for ch in (phone or "") if ch.isdigit())
    base = f"https://wa.me/{digits}" if digits else "https://wa.me/"
    return f"{base}?text={urllib.parse.quote(text)}"

def send_email(to, subject, text):
    """Returns (status, detail). Mock-logs when SMTP is not configured."""
    if not settings.smtp_host:
        log.info("WEEKLY PROMPT (mock, no SMTP) to=%s subject=%s\n%s", to, subject, text)
        return "mock_logged", "SMTP not configured; message logged instead of sent"
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = settings.smtp_from, to, subject
    msg.set_content(text)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=30) as s:
            if settings.smtp_use_tls:
                s.starttls()
            if settings.smtp_username:
                s.login(settings.smtp_username, settings.smtp_password)
            s.send_message(msg)
        return "sent", f"via {settings.smtp_host}"
    except Exception as e:  # keep the job alive; record the failure
        return "failed", str(e)[:500]

def setting_dict(s):
    return {"id": s.id, "storyteller_id": s.storyteller_id, "enabled": s.enabled,
            "channel": s.channel, "weekday": s.weekday, "email": s.email,
            "phone": s.phone, "language": s.language,
            "last_sent_at": s.last_sent_at.isoformat() if s.last_sent_at else None}

@router.get("/weekly-prompts/settings")
def get_setting(storyteller_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    st = own_storyteller(db, user, storyteller_id)
    s = db.query(models.WeeklyPromptSetting).filter_by(storyteller_id=st.id).first()
    if not s:
        return {"storyteller_id": st.id, "enabled": False, "channel": "email", "weekday": 6,
                "email": user.email, "phone": "", "language": st.language or "en", "last_sent_at": None}
    return setting_dict(s)

@router.put("/weekly-prompts/settings")
def put_setting(body: schemas.WeeklyPromptSettingIn, db: Session = Depends(get_db), user=Depends(current_user)):
    st = own_storyteller(db, user, body.storyteller_id)
    if body.channel not in ("email", "whatsapp", "both"):
        raise HTTPException(400, "channel must be email, whatsapp or both")
    s = db.query(models.WeeklyPromptSetting).filter_by(storyteller_id=st.id).first() \
        or models.WeeklyPromptSetting(user_id=user.id, storyteller_id=st.id)
    for k, v in body.model_dump(exclude={"storyteller_id"}).items():
        setattr(s, k, v)
    s.user_id = user.id
    db.add(s); db.commit(); db.refresh(s)
    return setting_dict(s)

@router.get("/weekly-prompts/next")
def preview_next(storyteller_id: str, language: str = "en", db: Session = Depends(get_db), user=Depends(current_user)):
    st = own_storyteller(db, user, storyteller_id)
    from ..question_selection import next_question
    sel = next_question(db, st.id, language=language)
    if sel["kind"] == "complete":
        return {"complete": True, "message": "Every guided question answered."}
    text = message_text(st, sel["prompt"], language, question=sel["question"])
    s = db.query(models.WeeklyPromptSetting).filter_by(storyteller_id=st.id).first()
    return {"kind": sel["kind"], "asked_by": sel["asked_by"],
            "family_question_id": sel["family_question"].id if sel["family_question"] else None,
            "prompt": prompt_dict(sel["prompt"]) if sel["prompt"] else None,
            "question": sel["question"],
            "message": text, "whatsapp_url": whatsapp_link(s.phone if s else "", text)}

def _is_due(s, now):
    if not s.enabled:
        return False
    if now.weekday() != s.weekday:
        return False
    last = s.last_sent_at
    if last is not None:
        if last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)
        if now - last < timedelta(days=6):
            return False
    return True

def run_weekly(db, storyteller_id=None, force=False, owner_id=None):
    """Deliver due weekly prompts. Shared by the endpoint and the CLI job."""
    now = datetime.now(timezone.utc)
    q = db.query(models.WeeklyPromptSetting).filter_by(enabled=True)
    if storyteller_id:
        q = q.filter_by(storyteller_id=storyteller_id)
    if owner_id:
        q = q.filter_by(user_id=owner_id)
    results = []
    for s in q.all():
        if not force and not _is_due(s, now):
            results.append({"storyteller_id": s.storyteller_id, "status": "not_due"})
            continue
        st = db.get(models.Storyteller, s.storyteller_id)
        from ..question_selection import next_question
        sel = next_question(db, s.storyteller_id, language=s.language, mark_asked=True) if st else {"kind": "complete"}
        p = sel.get("prompt")
        if not st or sel["kind"] == "complete":
            results.append({"storyteller_id": s.storyteller_id, "status": "complete"})
            continue
        text = message_text(st, p, s.language, question=sel["question"])
        deliveries = []
        if s.channel in ("email", "both"):
            to = s.email or (db.get(models.User, s.user_id).email if db.get(models.User, s.user_id) else "")
            status, detail = send_email(to, "Your Yaadein question for this week 🎙️", text) if to else ("failed", "no email")
            deliveries.append(("email", status, detail))
        if s.channel in ("whatsapp", "both"):
            deliveries.append(("whatsapp", "link_generated", whatsapp_link(s.phone, text)))
        for channel, status, detail in deliveries:
            db.add(models.WeeklyPromptDelivery(
                storyteller_id=st.id, prompt_id=p.id if p else None,
                family_question_id=sel["family_question"].id if sel["family_question"] else None,
                channel=channel, status=status, detail=detail))
        s.last_sent_at = now
        db.commit()
        results.append({"storyteller_id": st.id, "kind": sel["kind"], "asked_by": sel["asked_by"],
                        "prompt_id": p.id if p else None,
                        "family_question_id": sel["family_question"].id if sel["family_question"] else None,
                        "question": sel["question"],
                        "deliveries": [{"channel": c, "status": st_, "detail": d} for c, st_, d in deliveries]})
    return results

@router.post("/weekly-prompts/run")
def run(body: schemas.WeeklyRunIn, db: Session = Depends(get_db), user=Depends(current_user)):
    """Send this week's prompt now (force) or if due. Point a scheduler here weekly."""
    if body.storyteller_id:
        own_storyteller(db, user, body.storyteller_id)
    return {"results": run_weekly(db, body.storyteller_id, force=body.force, owner_id=user.id)}
