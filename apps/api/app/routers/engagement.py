"""Engagement features: no-login recording links, photos, original-audio
playback + QR share tokens, shareable story cards, family reactions and
owner notifications."""
import hashlib, io, logging, secrets, textwrap, time
from collections import defaultdict
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Request, Response
from sqlalchemy.orm import Session
from ..config import settings
from ..db import get_db
from .. import models, schemas, narration
from ..security import current_user
from ..providers import storage, transcription
from ..providers.voice import VoiceProviderError
from .access import chapter_access
from .stories import _make_chapter, chapter_dict, own_storyteller

log = logging.getLogger("yaadein.engagement")
router = APIRouter(tags=["engagement"])

IMAGE_SUFFIX = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp",
                "image/heic": ".heic", "image/gif": ".gif"}
AUDIO_SUFFIX = {"audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a",
                "audio/mpeg": ".mp3", "audio/wav": ".wav", "audio/x-m4a": ".m4a"}

# --- tiny in-process rate limiter for public endpoints (per token/IP) ---
_hits = defaultdict(list)
def rate_limit(key, limit=20, window=3600):
    now = time.time()
    _hits[key] = [t for t in _hits[key] if now - t < window]
    if len(_hits[key]) >= limit:
        raise HTTPException(429, "Too many requests — please try again later")
    _hits[key].append(now)

def _hash(token): return hashlib.sha256(token.encode()).hexdigest()
def _aware(dt): return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)

def notify(db, owner_id, message, storyteller_id=None, chapter_id=None, kind="reaction"):
    db.add(models.Notification(user_id=owner_id, storyteller_id=storyteller_id,
                               chapter_id=chapter_id, kind=kind, message=message))

# ---------------------------------------------------------- recording links
def _link_question(db, link, st):
    """Resolve what this link asks: explicit family question / photo /
    prompt, else family-first next question."""
    from ..question_selection import next_question, family_question_text
    if link.family_question_id:
        fq = db.get(models.FamilyQuestion, link.family_question_id)
        if fq and fq.status in ("open", "asked"):
            return {"kind": "family", "question": family_question_text(db, fq),
                    "prompt": None, "family_question": fq}
    if link.photo_id:
        ph = db.get(models.Photo, link.photo_id)
        if ph:
            cap = f" ({ph.caption})" if ph.caption else ""
            return {"kind": "photo",
                    "question": f"Tell me about this picture{cap}. Who is in it, where were you, and what do you remember from that day?",
                    "prompt": None, "family_question": None}
    if link.prompt_id:
        p = db.get(models.Prompt, link.prompt_id)
        if p:
            from .weekly import question_for
            return {"kind": "prompt", "question": question_for(p, st.language or "en"),
                    "prompt": p, "family_question": None}
    return next_question(db, st.id, language=st.language or "en")

def _valid_link(db, token):
    link = db.query(models.RecordingLink).filter_by(token_hash=_hash(token)).first()
    if not link or link.revoked:
        raise HTTPException(404, "This recording link is not valid")
    if _aware(link.expires_at) < datetime.now(timezone.utc):
        raise HTTPException(410, "This recording link has expired — ask your family for a new one")
    if link.uses >= link.max_uses:
        raise HTTPException(410, "This recording link has already been used — ask your family for a new one")
    return link

@router.post("/recording-links")
def create_recording_link(body: schemas.RecordingLinkIn, db: Session = Depends(get_db),
                          user=Depends(current_user)):
    """Owner generates a signed, expiring no-login link to send on WhatsApp."""
    st = own_storyteller(db, user, body.storyteller_id)
    token = secrets.token_urlsafe(32)
    link = models.RecordingLink(
        storyteller_id=st.id, created_by=user.id, token_hash=_hash(token),
        prompt_id=body.prompt_id, family_question_id=body.family_question_id,
        photo_id=body.photo_id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=body.expires_days),
        max_uses=body.max_uses)
    db.add(link); db.commit(); db.refresh(link)
    url = f"{settings.public_web_url.rstrip('/')}/r/{token}"
    sel = _link_question(db, link, st)
    wa_text = (f"Namaste {st.display_name} 🙏 A question for your Yaadein book:\n\n"
               f"“{sel['question']}”\n\nTap this link and just speak — no password needed:\n{url}")
    import urllib.parse
    return {"id": link.id, "url": url, "token": token, "question": sel["question"],
            "kind": sel["kind"], "expires_at": link.expires_at.isoformat(),
            "max_uses": link.max_uses,
            "whatsapp_url": f"https://wa.me/?text={urllib.parse.quote(wa_text)}",
            "whatsapp_text": wa_text}

@router.get("/recording-links")
def list_recording_links(storyteller_id: str, db: Session = Depends(get_db),
                         user=Depends(current_user)):
    st = own_storyteller(db, user, storyteller_id)
    return [{"id": l.id, "uses": l.uses, "max_uses": l.max_uses, "revoked": l.revoked,
             "expires_at": l.expires_at.isoformat(),
             "last_used_at": l.last_used_at.isoformat() if l.last_used_at else None,
             "created_at": l.created_at.isoformat() if l.created_at else None}
            for l in db.query(models.RecordingLink).filter_by(storyteller_id=st.id)
                       .order_by(models.RecordingLink.created_at.desc())]

@router.delete("/recording-links/{link_id}")
def revoke_recording_link(link_id: str, db: Session = Depends(get_db),
                          user=Depends(current_user)):
    link = db.get(models.RecordingLink, link_id)
    if not link:
        raise HTTPException(404, "Link not found")
    own_storyteller(db, user, link.storyteller_id)
    link.revoked = True; db.commit()
    return {"revoked": True}

@router.get("/public/recording-links/{token}")
def public_link_info(token: str, request: Request, db: Session = Depends(get_db)):
    rate_limit(f"link-info:{token[:12]}:{request.client.host if request.client else ''}", 60)
    link = _valid_link(db, token)
    st = db.get(models.Storyteller, link.storyteller_id)
    sel = _link_question(db, link, st)
    return {"storyteller_name": st.display_name, "language": st.language,
            "question": sel["question"], "kind": sel["kind"],
            "photo_id": link.photo_id,
            "photo_url": f"/public/recording-links/{token}/photo" if link.photo_id else None,
            "uses_left": link.max_uses - link.uses}

@router.get("/public/recording-links/{token}/photo")
def public_link_photo(token: str, db: Session = Depends(get_db)):
    link = _valid_link(db, token)
    ph = db.get(models.Photo, link.photo_id) if link.photo_id else None
    if not ph:
        raise HTTPException(404, "No photo on this link")
    return Response(storage.get(ph.storage_key), media_type=ph.mime_type)

@router.post("/public/recording-links/{token}/recordings")
async def public_link_recording(token: str, request: Request,
                                file: UploadFile = File(...),
                                db: Session = Depends(get_db)):
    """Grandparent records with no login: audio -> transcript -> chapter."""
    rate_limit(f"link-rec:{token[:12]}:{request.client.host if request.client else ''}", 10)
    link = _valid_link(db, token)
    st = db.get(models.Storyteller, link.storyteller_id)
    owner = db.get(models.User, st.owner_id)
    data = await file.read()
    if not data:
        raise HTTPException(400, "Empty recording")
    if len(data) > 50 * 1024 * 1024:
        raise HTTPException(413, "Recording too large (max 50 MB)")
    mime = (file.content_type or "audio/webm").split(";")[0].strip()
    if not mime.startswith("audio/"):
        raise HTTPException(415, "Please upload an audio recording")
    sel = _link_question(db, link, st)
    prompt = sel["prompt"]; fq = sel["family_question"]
    key = storage.put(data, suffix=AUDIO_SUFFIX.get(mime, ".webm"))
    rec = models.Recording(storyteller_id=st.id, prompt_id=prompt.id if prompt else None,
                           storage_key=key, mime_type=mime)
    db.add(rec); db.commit(); db.refresh(rec)
    from .providers import prefs_for
    pref = prefs_for(db, owner) if owner else None
    result = transcription.transcribe(data, key, language=st.language or "en",
                                      provider=pref.transcription_provider if pref else None)
    db.add(models.Transcript(recording_id=rec.id, text=result["text"],
                             language=result["language"], provider=result["provider"]))
    db.commit()
    chapter = _make_chapter(db, st, result["text"], prompt.id if prompt else None,
                            prompt.stage if prompt else ("family" if fq else "life"),
                            rec.id, user=owner,
                            family_question_id=fq.id if fq else None,
                            question_text=sel["question"])
    if link.photo_id:  # attach the picture to the chapter it inspired
        ph = db.get(models.Photo, link.photo_id)
        if ph and not ph.chapter_id:
            ph.chapter_id = chapter.id; db.commit()
    link.uses += 1
    link.last_used_at = datetime.now(timezone.utc)
    if owner:
        notify(db, owner.id, f"🎙️ {st.display_name} recorded a new story: “{chapter.title}”",
               storyteller_id=st.id, chapter_id=chapter.id, kind="new_chapter")
    db.commit()
    return {"ok": True, "chapter": {"id": chapter.id, "title": chapter.title,
                                    "summary": chapter.summary},
            "message": f"Dhanyavaad {st.display_name} 🙏 Your story is saved as “{chapter.title}”."}

@router.post("/public/recording-links/{token}/answers")
def public_link_text_answer(token: str, request: Request, body: schemas.ChapterAnswerIn,
                            db: Session = Depends(get_db)):
    """Written answer via the no-login link (typing instead of speaking)."""
    rate_limit(f"link-txt:{token[:12]}:{request.client.host if request.client else ''}", 10)
    link = _valid_link(db, token)
    text = (body.text or "").strip()
    if len(text) < 3:
        raise HTTPException(400, "Please write a little more")
    st = db.get(models.Storyteller, link.storyteller_id)
    owner = db.get(models.User, st.owner_id)
    sel = _link_question(db, link, st)
    prompt, fq = sel["prompt"], sel["family_question"]
    chapter = _make_chapter(db, st, text, prompt.id if prompt else None,
                            prompt.stage if prompt else ("family" if fq else "life"),
                            None, user=owner, family_question_id=fq.id if fq else None,
                            question_text=sel["question"])
    link.uses += 1; link.last_used_at = datetime.now(timezone.utc)
    if owner:
        notify(db, owner.id, f"✍️ {st.display_name} answered in writing: “{chapter.title}”",
               storyteller_id=st.id, chapter_id=chapter.id, kind="new_chapter")
    db.commit()
    return {"ok": True, "chapter": {"id": chapter.id, "title": chapter.title,
                                    "summary": chapter.summary}}

# ------------------------------------------------------------------- photos
def photo_dict(ph):
    return {"id": ph.id, "storyteller_id": ph.storyteller_id, "chapter_id": ph.chapter_id,
            "caption": ph.caption, "mime_type": ph.mime_type,
            "created_at": ph.created_at.isoformat() if ph.created_at else None}

@router.post("/photos")
async def upload_photo(storyteller_id: str = Form(...), chapter_id: str | None = Form(None),
                       caption: str = Form(""), file: UploadFile = File(...),
                       db: Session = Depends(get_db), user=Depends(current_user)):
    st = own_storyteller(db, user, storyteller_id)
    if chapter_id:
        c = db.get(models.Chapter, chapter_id)
        if not c or c.storyteller_id != st.id:
            raise HTTPException(404, "Chapter not found")
    mime = (file.content_type or "").split(";")[0].strip()
    if mime not in IMAGE_SUFFIX:
        raise HTTPException(415, "Please upload a JPEG, PNG, WebP, HEIC or GIF photo")
    data = await file.read()
    if len(data) > 20 * 1024 * 1024:
        raise HTTPException(413, "Photo too large (max 20 MB)")
    key = storage.put(data, suffix=IMAGE_SUFFIX[mime])
    ph = models.Photo(storyteller_id=st.id, chapter_id=chapter_id, storage_key=key,
                      mime_type=mime, caption=caption.strip()[:500])
    db.add(ph); db.commit(); db.refresh(ph)
    return photo_dict(ph)

@router.get("/photos")
def list_photos(storyteller_id: str | None = None, chapter_id: str | None = None,
                db: Session = Depends(get_db), user=Depends(current_user)):
    q = db.query(models.Photo)
    if chapter_id:
        chapter_access(db, user, chapter_id)
        q = q.filter_by(chapter_id=chapter_id)
    elif storyteller_id:
        own_storyteller(db, user, storyteller_id)
        q = q.filter_by(storyteller_id=storyteller_id)
    else:
        raise HTTPException(400, "Pass storyteller_id or chapter_id")
    return [photo_dict(ph) for ph in q.order_by(models.Photo.created_at)]

@router.get("/photos/{photo_id}/file")
def photo_file(photo_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    ph = db.get(models.Photo, photo_id)
    if not ph:
        raise HTTPException(404, "Photo not found")
    st = db.get(models.Storyteller, ph.storyteller_id)
    if not st or st.owner_id != user.id:
        # family members of a book for this storyteller may view photos
        book_ids = [b.id for b in db.query(models.Book).filter_by(storyteller_id=ph.storyteller_id)]
        share = (db.query(models.Share).filter(
            models.Share.book_id.in_(book_ids) if book_ids else False,
            models.Share.accepted_user_id == user.id,
            models.Share.status == "accepted").first()) if book_ids else None
        if not share:
            raise HTTPException(404, "Photo not found")
    return Response(storage.get(ph.storage_key), media_type=ph.mime_type,
                    headers={"Cache-Control": "private, max-age=3600"})

@router.delete("/photos/{photo_id}")
def delete_photo(photo_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    ph = db.get(models.Photo, photo_id)
    if not ph:
        raise HTTPException(404, "Photo not found")
    own_storyteller(db, user, ph.storyteller_id)
    db.delete(ph); db.commit()
    return {"deleted": True}

# ------------------------------------------------- original audio + QR share
def _original_recording(db, chapter):
    if chapter.recording_id:
        rec = db.get(models.Recording, chapter.recording_id)
        if rec:
            return rec
    return None

@router.get("/chapters/{chapter_id}/original-audio")
def original_audio(chapter_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    """Hear them say it: the storyteller's actual recording, laughter and all."""
    c, st, role = chapter_access(db, user, chapter_id)
    rec = _original_recording(db, c)
    if not rec:
        raise HTTPException(404, "No original recording for this chapter")
    return Response(storage.get(rec.storage_key), media_type=rec.mime_type,
                    headers={"Cache-Control": "private, max-age=3600"})

@router.post("/chapters/{chapter_id}/audio-share")
def set_audio_share(chapter_id: str, body: schemas.AudioShareIn,
                    db: Session = Depends(get_db), user=Depends(current_user)):
    """Owner consent switch for public QR listening links.

    Enabling the link lets the printed QR code play the chapter narrated in the
    storyteller's own cloned voice (with the original recording as a fallback
    when cloning/narration is unavailable)."""
    c, st, role = chapter_access(db, user, chapter_id)
    if role != "owner":
        raise HTTPException(403, "Only the book owner can share chapter audio")
    if body.enabled and not c.audio_share_token:
        c.audio_share_token = secrets.token_urlsafe(24)
    c.audio_share_enabled = body.enabled
    db.commit()
    url = (f"{settings.public_web_url.rstrip('/')}/listen/{c.audio_share_token}"
           if c.audio_share_enabled else None)
    return {"enabled": c.audio_share_enabled, "url": url,
            "has_original_audio": bool(c.recording_id)}

@router.get("/public/chapters/{share_token}")
def public_chapter_info(share_token: str, request: Request, db: Session = Depends(get_db)):
    rate_limit(f"pub-ch:{share_token[:12]}:{request.client.host if request.client else ''}", 120)
    c = (db.query(models.Chapter)
         .filter_by(audio_share_token=share_token, audio_share_enabled=True).first())
    if not c:
        raise HTTPException(404, "This listening link is not available")
    st = db.get(models.Storyteller, c.storyteller_id)
    return {"title": c.title, "summary": c.summary,
            "storyteller_name": st.display_name if st else "",
            "has_original_audio": bool(c.recording_id),
            "has_audio": bool(c.recording_id or c.audio_key),
            "audio_url": f"/public/chapters/{share_token}/audio"}

@router.get("/public/chapters/{share_token}/audio")
def public_chapter_audio(share_token: str, request: Request, db: Session = Depends(get_db)):
    rate_limit(f"pub-au:{share_token[:12]}:{request.client.host if request.client else ''}", 60)
    c = (db.query(models.Chapter)
         .filter_by(audio_share_token=share_token, audio_share_enabled=True).first())
    if not c:
        raise HTTPException(404, "This listening link is not available")
    # Printed-book QR: play the chapter narrated in the storyteller's cloned voice.
    try:
        audio, mime = narration.get_or_create_narration(
            db, c, allow_auto=True, fallback_preset=False)
        return Response(audio, media_type=mime,
                        headers={"Cache-Control": "public, max-age=3600"})
    except VoiceProviderError as e:
        log.warning("QR narration failed for chapter %s, falling back to original audio: %s", c.id, e)
    rec = _original_recording(db, c)
    if not rec:
        raise HTTPException(404, "No narration or recording available for this chapter")
    return Response(storage.get(rec.storage_key), media_type=rec.mime_type,
                    headers={"Cache-Control": "public, max-age=3600"})

# ------------------------------------------------------------- story card
@router.get("/chapters/{chapter_id}/card.png")
def story_card(chapter_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    """Shareable story card image: quote + photo (if any) + Yaadein branding,
    sized for WhatsApp (1080x1350)."""
    c, st, role = chapter_access(db, user, chapter_id)
    from PIL import Image, ImageDraw, ImageFont
    W, H = 1080, 1350
    img = Image.new("RGB", (W, H), (247, 236, 217))
    draw = ImageDraw.Draw(img)
    def font(size, bold=False):
        for path in ("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf" if bold
                     else "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
                     "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold
                     else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                continue
        return ImageFont.load_default()
    draw.rectangle([36, 36, W - 36, H - 36], outline=(201, 151, 79), width=4)
    y = 90
    ph = (db.query(models.Photo).filter_by(chapter_id=c.id)
          .order_by(models.Photo.created_at).first())
    if ph:
        try:
            photo = Image.open(io.BytesIO(storage.get(ph.storage_key))).convert("RGB")
            photo.thumbnail((W - 180, 520))
            img.paste(photo, ((W - photo.width) // 2, y))
            y += photo.height + 50
        except Exception:
            log.exception("story card photo failed")
    quote = (c.summary or c.body_markdown.split("\n\n")[0])[:220].strip()
    for line in textwrap.wrap(f"“{quote}”", width=30)[:6]:
        draw.text((W // 2, y), line, font=font(46), fill=(61, 43, 31), anchor="ma")
        y += 62
    y += 30
    for line in textwrap.wrap(c.title, width=34)[:2]:
        draw.text((W // 2, y), line, font=font(40, bold=True), fill=(138, 90, 43), anchor="ma")
        y += 54
    draw.text((W // 2, H - 170), f"— {st.display_name}, in their own voice",
              font=font(36), fill=(61, 43, 31), anchor="ma")
    draw.text((W // 2, H - 105), "Yaadein · your life, in your voice",
              font=font(32, bold=True), fill=(201, 151, 79), anchor="ma")
    buf = io.BytesIO(); img.save(buf, format="PNG")
    return Response(buf.getvalue(), media_type="image/png",
                    headers={"Content-Disposition": 'attachment; filename="yaadein-story-card.png"'})

# ------------------------------------------------------- reactions + notify
REACTION_KINDS = {"listen": "🎧 listened to", "heart": "❤️ loved",
                  "clap": "👏 applauded", "tear": "🥹 was moved by",
                  "laugh": "😄 laughed along with"}

@router.post("/chapters/{chapter_id}/reactions")
def react(chapter_id: str, body: schemas.ReactionIn, db: Session = Depends(get_db),
          user=Depends(current_user)):
    c, st, role = chapter_access(db, user, chapter_id)
    kind = body.kind if body.kind in REACTION_KINDS else "heart"
    # de-dupe listen events per user per chapter per day-ish (simple: one row
    # per user+kind, refreshed) so counts stay meaningful
    existing = (db.query(models.ChapterReaction)
                .filter_by(chapter_id=c.id, user_id=user.id, kind=kind).first())
    actor = user.name or user.email.split("@")[0].title()
    if existing:
        existing.created_at = datetime.now(timezone.utc)
        r = existing
    else:
        r = models.ChapterReaction(chapter_id=c.id, user_id=user.id,
                                   actor_name=actor, kind=kind)
        db.add(r)
    if st.owner_id != user.id:
        notify(db, st.owner_id,
               f"{actor} {REACTION_KINDS[kind]} {st.display_name}'s story “{c.title}”",
               storyteller_id=st.id, chapter_id=c.id, kind="reaction")
        _notify_owner_hook(db, st, c, actor, kind)
    db.commit()
    counts = {}
    for row in db.query(models.ChapterReaction).filter_by(chapter_id=c.id):
        counts[row.kind] = counts.get(row.kind, 0) + 1
    return {"kind": kind, "reactions": counts}

def _notify_owner_hook(db, st, chapter, actor, kind):
    """Optional WhatsApp/email nudge to the owner (mock-logged without keys).
    Only when a weekly-prompt setting has a phone/email to reach them."""
    try:
        s = db.query(models.WeeklyPromptSetting).filter_by(storyteller_id=st.id).first()
        text = (f"{actor} {REACTION_KINDS[kind]} {st.display_name}'s story "
                f"“{chapter.title}” on Yaadein 📖")
        if s and s.phone:
            from .. import whatsapp as wa
            wa.send_text(s.phone, text)
        elif s and s.email:
            from .weekly import send_email
            send_email(s.email, "Someone listened to a Yaadein story 🎧", text)
    except Exception:
        log.exception("reaction notification hook failed")

@router.get("/chapters/{chapter_id}/reactions")
def list_reactions(chapter_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    chapter_access(db, user, chapter_id)
    rows = (db.query(models.ChapterReaction).filter_by(chapter_id=chapter_id)
            .order_by(models.ChapterReaction.created_at.desc()))
    counts = {}
    for r in rows:
        counts[r.kind] = counts.get(r.kind, 0) + 1
    return {"reactions": counts,
            "recent": [{"actor_name": r.actor_name, "kind": r.kind,
                        "created_at": r.created_at.isoformat() if r.created_at else None}
                       for r in rows[:20]]}

@router.get("/notifications")
def list_notifications(db: Session = Depends(get_db), user=Depends(current_user)):
    rows = (db.query(models.Notification).filter_by(user_id=user.id)
            .order_by(models.Notification.created_at.desc()).limit(50))
    return [{"id": n.id, "kind": n.kind, "message": n.message, "is_read": n.is_read,
             "chapter_id": n.chapter_id,
             "created_at": n.created_at.isoformat() if n.created_at else None}
            for n in rows]

@router.post("/notifications/read-all")
def read_all_notifications(db: Session = Depends(get_db), user=Depends(current_user)):
    db.query(models.Notification).filter_by(user_id=user.id, is_read=False) \
      .update({"is_read": True})
    db.commit()
    return {"ok": True}
