"""WhatsApp Q&A channel: send guided questions to a storyteller on WhatsApp
and turn their text / voice-note answers into book chapters.

Flow:
1. Owner links a phone number to a storyteller (POST /whatsapp/link) and/or
   sends a question (POST /whatsapp/send-question). A WhatsAppSession maps
   phone -> storyteller + the prompt awaiting an answer.
2. The storyteller replies on WhatsApp. Meta (POST /webhooks/whatsapp) or
   Twilio (POST /webhooks/whatsapp/twilio) delivers the message:
   - text answer  -> transcript -> chapter (existing chapter-writer pipeline)
   - voice note   -> download media -> recording -> transcribe -> chapter
3. We reply on WhatsApp with a confirmation + the next guided question, and
   advance the session.

With no provider keys (WHATSAPP_PROVIDER=mock, the default) outbound messages
are logged and a wa.me link is returned, so everything is testable offline.
"""
import hashlib
import hmac
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from .. import models, schemas, whatsapp as wa
from ..config import settings
from ..db import get_db
from ..providers import storage, transcription
from ..security import current_user
from .prompts import prompt_dict
from .stories import _make_chapter, chapter_dict, own_storyteller
from .weekly import next_prompt_for, question_for

log = logging.getLogger("yaadein.whatsapp")
router = APIRouter(tags=["whatsapp"])

AUDIO_SUFFIX = {"audio/ogg": ".ogg", "audio/mpeg": ".mp3", "audio/mp4": ".m4a",
                "audio/amr": ".amr", "audio/webm": ".webm", "audio/wav": ".wav"}


def _now():
    return datetime.now(timezone.utc)


def _session_for(db, phone, storyteller_id=None):
    sess = db.query(models.WhatsAppSession).filter_by(phone=phone).first()
    if sess and storyteller_id and sess.storyteller_id != storyteller_id:
        sess.storyteller_id = storyteller_id
    if not sess and storyteller_id:
        sess = models.WhatsAppSession(phone=phone, storyteller_id=storyteller_id)
        db.add(sess)
    return sess


def _log_msg(db, phone, storyteller_id, direction, kind, body, provider="mock",
             status="", chapter_id=None):
    db.add(models.WhatsAppMessage(phone=phone, storyteller_id=storyteller_id,
                                  direction=direction, kind=kind, body=(body or "")[:4000],
                                  provider=provider, status=status, chapter_id=chapter_id))


def question_text(st, prompt, question=None):
    q = question or question_for(prompt, st.language or "en")
    return (f"Namaste {st.display_name} 🙏 Yaadein ka aaj ka sawaal / today's question:\n\n"
            f"“{q}”\n\nReply here with a voice note 🎙️ or write your answer — "
            f"2–5 minutes is perfect. It will become a chapter in your book. 📖")


def _send_question(db, st, phone, prompt, family_question=None, question=None):
    """Record session state, send the question, log it. Returns result dict.
    Family-suggested questions are sent first, phrased "Priya wants to know:"."""
    sess = _session_for(db, phone, st.id)
    sess.prompt_id = prompt.id if prompt else None
    sess.family_question_id = family_question.id if family_question else None
    sess.status = "awaiting_answer"
    sess.last_question_at = _now()
    if family_question and family_question.status == "open":
        family_question.status = "asked"
        family_question.asked_at = _now()
    q = question or question_for(prompt, st.language or "en")
    text = question_text(st, prompt, question=q)
    result = wa.send_text(phone, text, template_param=q)
    _log_msg(db, phone, st.id, "outbound", "question", text,
             provider=result["provider"], status=result["status"])
    db.commit()
    return {"phone": phone, "provider": result["provider"], "status": result["status"],
            "detail": result["detail"], "whatsapp_url": result["whatsapp_url"],
            "kind": "family" if family_question else "prompt",
            "family_question_id": family_question.id if family_question else None,
            "question": q,
            "prompt": prompt_dict(prompt, st.language) if prompt else None,
            "note": ("Outside WhatsApp's 24-hour window Meta/Twilio require an approved "
                     "template message; set META_WHATSAPP_TEMPLATE for Meta.")}


# ---------------------------------------------------------------- owner API
@router.post("/whatsapp/link")
def link_whatsapp(body: schemas.WhatsAppLinkIn, db: Session = Depends(get_db),
                  user=Depends(current_user)):
    st = own_storyteller(db, user, body.storyteller_id)
    phone = wa.normalize_phone(body.phone)
    if len(phone) < 10:
        raise HTTPException(422, "Phone must include country code, e.g. +91 98765 43210")
    st.whatsapp_phone = phone
    sess = _session_for(db, phone, st.id)
    db.commit()
    return {"storyteller_id": st.id, "phone": phone, "linked": True,
            "provider": wa.provider(), "status": sess.status}


@router.get("/whatsapp/status")
def whatsapp_status(storyteller_id: str, db: Session = Depends(get_db),
                    user=Depends(current_user)):
    st = own_storyteller(db, user, storyteller_id)
    sess = (db.query(models.WhatsAppSession).filter_by(storyteller_id=st.id)
            .order_by(models.WhatsAppSession.updated_at.desc()).first())
    prompt = db.get(models.Prompt, sess.prompt_id) if sess and sess.prompt_id else None
    return {"storyteller_id": st.id, "phone": st.whatsapp_phone or None,
            "linked": bool(st.whatsapp_phone), "provider": wa.provider(),
            "session_status": sess.status if sess else None,
            "awaiting_question": question_for(prompt, st.language or "en") if prompt else None,
            "last_question_at": sess.last_question_at.isoformat() if sess and sess.last_question_at else None,
            "last_answer_at": sess.last_answer_at.isoformat() if sess and sess.last_answer_at else None,
            "webhook_url": f"{settings.public_web_url.rstrip('/')}/webhooks/whatsapp"}


@router.post("/whatsapp/send-question")
def send_question(body: schemas.WhatsAppSendQuestionIn, db: Session = Depends(get_db),
                  user=Depends(current_user)):
    st = own_storyteller(db, user, body.storyteller_id)
    phone = wa.normalize_phone(body.phone or st.whatsapp_phone)
    if len(phone) < 10:
        raise HTTPException(422, "Link a WhatsApp number first (with country code)")
    st.whatsapp_phone = phone
    if body.prompt_id:
        prompt = db.get(models.Prompt, body.prompt_id)
        if not prompt:
            raise HTTPException(404, "Prompt not found")
        return _send_question(db, st, phone, prompt)
    from ..question_selection import next_question
    sel = next_question(db, st.id, language=st.language or "en")
    if sel["kind"] == "complete":
        raise HTTPException(409, "Every guided question has been answered")
    return _send_question(db, st, phone, sel["prompt"],
                          family_question=sel["family_question"], question=sel["question"])


# ------------------------------------------------------------ inbound logic
def _find_storyteller(db, phone):
    sess = db.query(models.WhatsAppSession).filter_by(phone=phone).first()
    if sess:
        st = db.get(models.Storyteller, sess.storyteller_id)
        if st:
            return st, sess
    st = db.query(models.Storyteller).filter_by(whatsapp_phone=phone).first()
    if st:
        return st, _session_for(db, phone, st.id)
    return None, None


def _answer_to_chapter(db, st, sess, text=None, audio=None, mime="audio/ogg"):
    """Run the existing pipeline: (recording ->) transcript -> chapter.
    Returns the Chapter. `audio` is (bytes, mime) for voice notes."""
    owner = db.get(models.User, st.owner_id)
    prompt_id = sess.prompt_id if sess else None
    family_question_id = sess.family_question_id if sess else None
    question_text_ = ""
    if family_question_id:
        from ..question_selection import family_question_text
        fq = db.get(models.FamilyQuestion, family_question_id)
        question_text_ = family_question_text(db, fq) if fq else ""
    prompt = db.get(models.Prompt, prompt_id) if prompt_id else None
    if not prompt and not family_question_id:
        prompt = next_prompt_for(db, st.id)
    if prompt:
        prompt_id = prompt.id
    ps = models.PromptSession(storyteller_id=st.id, prompt_id=prompt_id,
                              status="chapter_created") if prompt_id else None
    if ps:
        db.add(ps); db.flush()
    recording_id = None
    if audio is not None:
        data, mime = audio
        suffix = AUDIO_SUFFIX.get((mime or "").split(";")[0].strip(), ".ogg")
        key = storage.put(data, suffix=suffix)
        rec = models.Recording(storyteller_id=st.id,
                               prompt_session_id=ps.id if ps else None,
                               storage_key=key, mime_type=mime or "audio/ogg")
        db.add(rec); db.commit(); db.refresh(rec)
        recording_id = rec.id
        from .providers import prefs_for
        pref = prefs_for(db, owner) if owner else None
        result = transcription.transcribe(data, key, language=st.language or "en",
                                          provider=pref.transcription_provider if pref else None)
        text = result["text"]
        db.add(models.Transcript(recording_id=rec.id, text=text,
                                 language=result["language"], provider=result["provider"]))
        db.commit()
    chapter = _make_chapter(db, st, text or "", prompt_id,
                            prompt.stage if prompt else "family", recording_id, user=owner,
                            family_question_id=family_question_id,
                            question_text=question_text_)
    return chapter


def handle_inbound(db, phone, text=None, audio=None, provider="meta"):
    """Shared Meta/Twilio inbound handling. Returns a summary dict; also sends
    the WhatsApp confirmation + next question (mock-logged without keys)."""
    phone = wa.normalize_phone(phone)
    st, sess = _find_storyteller(db, phone)
    if not st:
        reply = ("Namaste 🙏 This number isn't linked to a Yaadein book yet. "
                 "Ask your family to link it in Yaadein Settings → WhatsApp.")
        result = wa.send_text(phone, reply)
        _log_msg(db, phone, None, "inbound", "audio" if audio else "text", text or "",
                 provider=provider, status="unlinked")
        _log_msg(db, phone, None, "outbound", "reply", reply,
                 provider=result["provider"], status=result["status"])
        db.commit()
        return {"ok": True, "linked": False, "reply": reply}
    kind = "audio" if audio is not None else "text"
    chapter = _answer_to_chapter(db, st, sess, text=text, audio=audio)
    if sess:
        sess.status = "answered"
        sess.last_answer_at = _now()
    _log_msg(db, phone, st.id, "inbound", kind, text or f"[voice note -> {chapter.title}]",
             provider=provider, status="received", chapter_id=chapter.id)
    db.commit()
    # Confirmation + next question (advances the session).
    from ..question_selection import next_question
    sel = next_question(db, st.id, language=st.language or "en")
    nxt = sel["prompt"]
    if sel["kind"] != "complete":
        sent = _send_question(db, st, phone, nxt,
                              family_question=sel["family_question"], question=sel["question"])
        reply = (f"Dhanyavaad {st.display_name} 🙏 Your story is saved as the chapter "
                 f"“{chapter.title}”.\n\nNext question:\n“{sent['question']}”\n\n"
                 f"Reply with a voice note 🎙️ or write your answer whenever you're ready.")
        # _send_question already sent the bare question; in mock mode that's the
        # logged message. For real providers the confirmation is a second text.
        if sent["provider"] != "mock":
            confirm = wa.send_text(phone, reply)
            _log_msg(db, phone, st.id, "outbound", "reply", reply,
                     provider=confirm["provider"], status=confirm["status"],
                     chapter_id=chapter.id)
            db.commit()
    else:
        reply = (f"Dhanyavaad {st.display_name} 🙏 Your story is saved as the chapter "
                 f"“{chapter.title}”. That was the last guided question — your book is complete! 📖")
        result = wa.send_text(phone, reply)
        _log_msg(db, phone, st.id, "outbound", "reply", reply,
                 provider=result["provider"], status=result["status"], chapter_id=chapter.id)
        db.commit()
    return {"ok": True, "linked": True, "chapter": chapter_dict(chapter),
            "next_question": sel["question"] if sel["kind"] != "complete" else None,
            "reply": reply}


# ------------------------------------------------------------------- webhooks
@router.get("/webhooks/whatsapp")
def meta_verify(request: Request):
    """Meta webhook verification challenge."""
    params = request.query_params
    if (params.get("hub.mode") == "subscribe"
            and settings.meta_whatsapp_verify_token
            and hmac.compare_digest(params.get("hub.verify_token", ""),
                                    settings.meta_whatsapp_verify_token)):
        return PlainTextResponse(params.get("hub.challenge", ""))
    raise HTTPException(403, "Webhook verification failed")


@router.post("/webhooks/whatsapp")
async def meta_webhook(request: Request, db: Session = Depends(get_db)):
    raw = await request.body()
    if settings.meta_whatsapp_app_secret:
        sig = request.headers.get("x-hub-signature-256", "")
        expected = "sha256=" + hmac.new(settings.meta_whatsapp_app_secret.encode(),
                                        raw, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            raise HTTPException(403, "Invalid webhook signature")
    try:
        payload = await request.json()
    except Exception:
        return {"ok": True, "ignored": "non-json"}
    results = []
    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value", {})
            for msg in value.get("messages", []) or []:
                phone = msg.get("from", "")
                mtype = msg.get("type")
                if mtype == "text":
                    results.append(handle_inbound(
                        db, phone, text=(msg.get("text") or {}).get("body", ""), provider="meta"))
                elif mtype in ("audio", "voice"):
                    media_id = (msg.get(mtype) or {}).get("id")
                    if not media_id:
                        continue
                    try:
                        audio = wa.download_meta_media(media_id)
                    except Exception:
                        log.exception("Meta media download failed")
                        results.append({"ok": False, "error": "media_download_failed"})
                        continue
                    results.append(handle_inbound(db, phone, audio=audio, provider="meta"))
                # statuses / other types: acknowledge and ignore
    return {"ok": True, "processed": results}


@router.post("/webhooks/whatsapp/twilio")
async def twilio_webhook(request: Request, db: Session = Depends(get_db)):
    form = dict(await request.form())
    if settings.twilio_auth_token:
        # Twilio signature: HMAC-SHA1 over URL + sorted form params, base64.
        import base64
        url = str(request.url)
        data = url + "".join(k + form[k] for k in sorted(form))
        expected = base64.b64encode(hmac.new(
            settings.twilio_auth_token.encode(), data.encode(), hashlib.sha1).digest()).decode()
        if not hmac.compare_digest(request.headers.get("x-twilio-signature", ""), expected):
            raise HTTPException(403, "Invalid Twilio signature")
    phone = wa.normalize_phone(form.get("From", ""))
    num_media = int(form.get("NumMedia") or 0)
    media_url = form.get("MediaUrl0")
    media_type = form.get("MediaContentType0", "")
    if num_media and media_url and media_type.startswith("audio"):
        try:
            audio = wa.download_twilio_media(media_url)
        except Exception:
            log.exception("Twilio media download failed")
            return {"ok": False, "error": "media_download_failed"}
        return handle_inbound(db, phone, audio=audio, provider="twilio")
    return handle_inbound(db, phone, text=form.get("Body", ""), provider="twilio")
