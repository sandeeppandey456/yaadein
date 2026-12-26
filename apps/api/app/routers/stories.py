from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from fastapi.responses import PlainTextResponse, HTMLResponse, Response
from sqlalchemy.orm import Session
from ..db import get_db
from .. import models, schemas
from ..security import current_user
from ..providers import transcription, chapter_writer, storage

router = APIRouter(tags=["stories"])

def own_storyteller(db, user, sid):
    st = db.get(models.Storyteller, sid)
    if not st or st.owner_id != user.id: raise HTTPException(404, "Storyteller not found")
    return st

def chapter_dict(c, db=None):
    d = {"id": c.id, "storyteller_id": c.storyteller_id, "stage": c.stage,
    "title": c.title, "body_markdown": c.body_markdown, "summary": c.summary,
    "status": c.status, "sort_order": c.sort_order, "has_audio": bool(c.audio_key),
    "prompt_id": c.prompt_id, "family_question_id": c.family_question_id,
    "has_original_audio": bool(c.recording_id),
    "audio_share_enabled": bool(c.audio_share_enabled),
    "source_text": c.source_text or "",
    "created_at": c.created_at.isoformat() if c.created_at else None,
    "updated_at": c.updated_at.isoformat() if c.updated_at else None}
    if db is not None:
        d["version"] = db.query(models.ChapterVersion).filter_by(chapter_id=c.id).count()
        d["recordings_count"] = len(chapter_recordings(db, c))
        d["photos"] = [{"id": ph.id, "caption": ph.caption}
                       for ph in db.query(models.Photo).filter_by(chapter_id=c.id)
                                     .order_by(models.Photo.created_at)]
        d["reactions"] = {}
        for r in db.query(models.ChapterReaction).filter_by(chapter_id=c.id):
            d["reactions"][r.kind] = d["reactions"].get(r.kind, 0) + 1
    return d

def _snapshot(db, c, instruction=""):
    n = db.query(models.ChapterVersion).filter_by(chapter_id=c.id).count()
    v = models.ChapterVersion(chapter_id=c.id, version=n + 1, title=c.title, summary=c.summary,
                              body_markdown=c.body_markdown, source_text=c.source_text or "",
                              instruction=instruction or "")
    db.add(v); db.commit(); db.refresh(v)
    return v

def _ensure_baseline(db, c):
    if db.query(models.ChapterVersion).filter_by(chapter_id=c.id).count() == 0:
        _snapshot(db, c, "Original chapter")

def _regenerate(db, c, st, user, source_text, instruction):
    _ensure_baseline(db, c)
    prompt = db.get(models.Prompt, c.prompt_id) if c.prompt_id else None
    from .providers import prefs_for
    pref = prefs_for(db, user) if user else None
    written = chapter_writer.update_chapter(
        {"title": c.title, "summary": c.summary, "body_markdown": c.body_markdown},
        source_text, instruction or "", prompt.question_en if prompt else "", st.display_name,
        provider=pref.llm_provider if pref else None,
        model=(pref.llm_model or None) if pref else None)
    c.title = written.get("title") or c.title
    c.summary = written.get("summary", c.summary)
    c.body_markdown = written.get("body_markdown") or c.body_markdown
    if source_text:
        c.source_text = source_text
    c.audio_key = None  # narration no longer matches the text
    db.commit(); db.refresh(c)
    _snapshot(db, c, instruction or "Updated answer")
    return c

@router.post("/storytellers")
def create_storyteller(body: schemas.StorytellerIn, db: Session = Depends(get_db), user=Depends(current_user)):
    st = models.Storyteller(owner_id=user.id, **body.model_dump())
    db.add(st); db.commit(); db.refresh(st)
    return {"id": st.id, "display_name": st.display_name, "relation": st.relation, "language": st.language}


@router.post("/storytellers/ensure")
def ensure_storyteller(body: schemas.StorytellerEnsureIn | None = None,
                       db: Session = Depends(get_db), user=Depends(current_user)):
    """Return the user's first storyteller, or create one from their profile.
    New accounts get their own name/relation/language instead of a silent 'Papa'."""
    st = (db.query(models.Storyteller).filter_by(owner_id=user.id)
            .order_by(models.Storyteller.created_at).first())
    if st:
        return {"id": st.id, "display_name": st.display_name, "relation": st.relation,
                "language": st.language, "created": False}
    body = body or schemas.StorytellerEnsureIn()
    name = (body.display_name or "").strip() or (user.name or "").strip() or "My Story"
    st = models.Storyteller(owner_id=user.id, display_name=name[:120],
                            relation=(body.relation or "self")[:40],
                            language=(body.language or "en")[:20])
    db.add(st); db.commit(); db.refresh(st)
    return {"id": st.id, "display_name": st.display_name, "relation": st.relation,
            "language": st.language, "created": True}


@router.get("/storytellers")
def list_storytellers(db: Session = Depends(get_db), user=Depends(current_user)):
    return [{"id": s.id, "display_name": s.display_name, "relation": s.relation,
             "language": s.language, "birth_year": s.birth_year}
            for s in db.query(models.Storyteller).filter_by(owner_id=user.id)
                      .order_by(models.Storyteller.created_at)]


@router.patch("/storytellers/{storyteller_id}")
def update_storyteller(storyteller_id: str, body: schemas.StorytellerUpdateIn,
                       db: Session = Depends(get_db), user=Depends(current_user)):
    st = own_storyteller(db, user, storyteller_id)
    for k, v in body.model_dump(exclude_none=True).items():
        if k == "display_name":
            v = (v or "").strip()[:120] or st.display_name
        if k == "relation":
            v = (v or "").strip()[:40] or st.relation
        if k == "language":
            v = (v or "").strip()[:20] or st.language
        setattr(st, k, v)
    db.commit(); db.refresh(st)
    return {"id": st.id, "display_name": st.display_name, "relation": st.relation,
            "language": st.language, "birth_year": st.birth_year}


@router.post("/recordings")
async def upload_recording(storyteller_id: str = Form(...), prompt_session_id: str | None = Form(None),
                           prompt_id: str | None = Form(None),
                           family_question_id: str | None = Form(None),
                           client_id: str | None = Form(None),
                           file: UploadFile = File(...), db: Session = Depends(get_db), user=Depends(current_user)):
    st = own_storyteller(db, user, storyteller_id)
    if prompt_id:
        prompt = db.get(models.Prompt, prompt_id)
        if not prompt:
            prompt_id = None  # demo/unknown prompt ids must not break the upload
        elif prompt.owner_id and prompt.owner_id != user.id:
            raise HTTPException(404, "Question not found")
    if family_question_id and not db.get(models.FamilyQuestion, family_question_id):
        family_question_id = None
    client_id = (client_id or "").strip()[:128] or None
    if client_id:  # idempotent retry of an offline/saved recording
        existing = (db.query(models.Recording)
                    .filter_by(storyteller_id=st.id, client_id=client_id).first())
        if existing:
            return {"id": existing.id, "storage_key": existing.storage_key,
                    "deduplicated": True, "client_id": client_id}
    data = await file.read()
    if len(data) > 50 * 1024 * 1024:
        raise HTTPException(413, "Recording too large (max 50 MB)")
    suffix = {"audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a",
              "audio/mpeg": ".mp3", "audio/wav": ".wav"}.get(
                  (file.content_type or "").split(";")[0].strip(), ".webm")
    key = storage.put(data, suffix=suffix)
    rec = models.Recording(storyteller_id=st.id, prompt_session_id=prompt_session_id,
                           prompt_id=prompt_id, family_question_id=family_question_id,
                           client_id=client_id,
                           storage_key=key, mime_type=file.content_type or "audio/webm")
    db.add(rec); db.commit(); db.refresh(rec)
    return {"id": rec.id, "storage_key": key, "client_id": client_id}

@router.post("/recordings/{recording_id}/transcribe")
def transcribe_recording(recording_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    rec = db.get(models.Recording, recording_id)
    if not rec: raise HTTPException(404, "Recording not found")
    own_storyteller(db, user, rec.storyteller_id)
    existing = (db.query(models.Transcript).filter_by(recording_id=rec.id)
                .order_by(models.Transcript.created_at.desc()).first())
    if existing:  # retries/offline replays must not create duplicate transcripts
        return {"id": existing.id, "text": existing.text, "provider": existing.provider,
                "deduplicated": True}
    from .providers import prefs_for
    pref = prefs_for(db, user)
    result = transcription.transcribe(storage.get(rec.storage_key), rec.storage_key,
                                      provider=pref.transcription_provider if pref else None)
    t = models.Transcript(recording_id=rec.id, text=result["text"],
                          language=result["language"], provider=result["provider"])
    db.add(t); db.commit(); db.refresh(t)
    return {"id": t.id, "text": t.text, "provider": t.provider}

def _make_chapter(db, st, transcript_text, prompt_id, stage, recording_id=None, user=None, family_question_id=None, question_text=""):
    prompt = db.get(models.Prompt, prompt_id) if prompt_id else None
    from .providers import prefs_for
    pref = prefs_for(db, user) if user else None
    written = chapter_writer.write_chapter(transcript_text, prompt.question_en if prompt else question_text, st.display_name,
        provider=pref.llm_provider if pref else None,
        model=(pref.llm_model or None) if pref else None)
    count = db.query(models.Chapter).filter_by(storyteller_id=st.id).count()
    ch = models.Chapter(storyteller_id=st.id, recording_id=recording_id, prompt_id=prompt_id,
                        family_question_id=family_question_id,
                        stage=prompt.stage if prompt else stage, title=written["title"],
                        body_markdown=written["body_markdown"], summary=written.get("summary", ""),
                        source_text=transcript_text, sort_order=count)
    db.add(ch); db.commit(); db.refresh(ch)
    if recording_id:
        rec = db.get(models.Recording, recording_id)
        if rec:
            rec.chapter_id = ch.id; db.commit()
    _snapshot(db, ch, "Original chapter")
    if prompt_id:  # mark the guided question answered so it never repeats
        sess = (db.query(models.PromptSession)
                .filter_by(storyteller_id=st.id, prompt_id=prompt_id).first())
        if sess:
            sess.status = "chapter_created"
        else:
            db.add(models.PromptSession(storyteller_id=st.id, prompt_id=prompt_id,
                                        status="chapter_created"))
        db.commit()
    if family_question_id:
        from ..question_selection import mark_family_answered
        mark_family_answered(db, family_question_id, ch.id)
    return ch

@router.post("/chapters/from-recording/{recording_id}")
def chapter_from_recording(recording_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    rec = db.get(models.Recording, recording_id)
    if not rec: raise HTTPException(404, "Recording not found")
    st = own_storyteller(db, user, rec.storyteller_id)
    existing = db.query(models.Chapter).filter_by(recording_id=rec.id).first()
    if existing:  # idempotent retry after a dropped response / offline queue replay
        return chapter_dict(existing, db)
    t = db.query(models.Transcript).filter_by(recording_id=rec.id).order_by(models.Transcript.created_at.desc()).first()
    if not t: raise HTTPException(400, "Transcribe the recording first")
    prompt_id = rec.prompt_id
    if rec.prompt_session_id:
        sess = db.get(models.PromptSession, rec.prompt_session_id)
        if sess:
            prompt_id = prompt_id or sess.prompt_id; sess.status = "chapter_created"; db.commit()
    fq = db.get(models.FamilyQuestion, rec.family_question_id) if rec.family_question_id else None
    return chapter_dict(_make_chapter(db, st, t.text, prompt_id, "family" if fq else "life",
                                      rec.id, user=user,
                                      family_question_id=fq.id if fq else None,
                                      question_text=fq.question if fq else ""), db)

@router.post("/chapters/from-transcript")
def chapter_from_transcript(body: schemas.ChapterFromTranscriptIn, db: Session = Depends(get_db), user=Depends(current_user)):
    st = own_storyteller(db, user, body.storyteller_id)
    return chapter_dict(_make_chapter(db, st, body.transcript, body.prompt_id, body.stage, user=user), db)

@router.get("/chapters")
def list_chapters(storyteller_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    own_storyteller(db, user, storyteller_id)
    return [chapter_dict(c, db) for c in db.query(models.Chapter)
            .filter_by(storyteller_id=storyteller_id).order_by(models.Chapter.sort_order)]

@router.get("/chapters/{chapter_id}")
def get_chapter(chapter_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    from .access import chapter_access
    c, st, role = chapter_access(db, user, chapter_id)
    return {**chapter_dict(c, db), "role": role}

@router.patch("/chapters/{chapter_id}")
def update_chapter(chapter_id: str, body: schemas.ChapterUpdateIn, db: Session = Depends(get_db), user=Depends(current_user)):
    """Owner-only. With edited_answer and/or instruction, the LLM regenerates
    title/summary/body; plain title/body/status edits apply directly.
    Every change is versioned and invalidates cached narration."""
    c = db.get(models.Chapter, chapter_id)
    if not c: raise HTTPException(404, "Chapter not found")
    st = own_storyteller(db, user, c.storyteller_id)
    if body.edited_answer is not None or body.instruction:
        source = body.edited_answer if body.edited_answer is not None else (c.source_text or "")
        _regenerate(db, c, st, user, source, body.instruction or "")
    direct = {k: v for k, v in body.model_dump(exclude_none=True).items()
              if k in ("title", "body_markdown", "status")}
    if direct:
        _ensure_baseline(db, c)
        for k, v in direct.items(): setattr(c, k, v)
        if "body_markdown" in direct or "title" in direct:
            c.audio_key = None
        db.commit(); db.refresh(c)
        _snapshot(db, c, "Manual edit")
    return chapter_dict(c, db)

@router.post("/chapters/{chapter_id}/answers")
def append_answer(chapter_id: str, body: schemas.ChapterAnswerIn, db: Session = Depends(get_db), user=Depends(current_user)):
    """Append a new written/recorded answer; LLM merges it into the chapter."""
    c = db.get(models.Chapter, chapter_id)
    if not c: raise HTTPException(404, "Chapter not found")
    st = own_storyteller(db, user, c.storyteller_id)
    new_text = (body.text or "").strip()
    if body.recording_id:
        rec = db.get(models.Recording, body.recording_id)
        if not rec or rec.storyteller_id != st.id: raise HTTPException(404, "Recording not found")
        if rec.chapter_id == c.id:
            # Same recording replayed after a dropped response: don't merge/version twice.
            return chapter_dict(c, db)
        t = db.query(models.Transcript).filter_by(recording_id=rec.id).order_by(models.Transcript.created_at.desc()).first()
        if not t:
            from .providers import prefs_for
            pref = prefs_for(db, user)
            result = transcription.transcribe(storage.get(rec.storage_key), rec.storage_key,
                                              provider=pref.transcription_provider if pref else None)
            t = models.Transcript(recording_id=rec.id, text=result["text"],
                                  language=result["language"], provider=result["provider"])
            db.add(t); db.commit()
        new_text = (new_text + "\n\n" + t.text).strip() if new_text else t.text
        rec.chapter_id = c.id
        if not rec.prompt_id and c.prompt_id: rec.prompt_id = c.prompt_id
        db.commit()
    if not new_text: raise HTTPException(400, "Provide text or a recording_id")
    source = (c.source_text or "").strip()
    if not body.recording_id and (source == new_text or source.endswith("\n\n" + new_text)):
        # Same written answer replayed after a dropped response: don't merge/version twice.
        return chapter_dict(c, db)
    merged = (source + "\n\n" + new_text).strip()
    _regenerate(db, c, st, user, merged,
                body.instruction or "Weave this additional answer into the chapter.")
    return chapter_dict(c, db)

@router.get("/chapters/{chapter_id}/versions")
def chapter_versions(chapter_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    c = db.get(models.Chapter, chapter_id)
    if not c: raise HTTPException(404, "Chapter not found")
    own_storyteller(db, user, c.storyteller_id)
    _ensure_baseline(db, c)
    return [{"version": v.version, "title": v.title, "summary": v.summary,
             "body_markdown": v.body_markdown, "source_text": v.source_text,
             "instruction": v.instruction,
             "created_at": v.created_at.isoformat() if v.created_at else None}
            for v in db.query(models.ChapterVersion).filter_by(chapter_id=c.id)
                       .order_by(models.ChapterVersion.version.desc())]

@router.post("/chapters/{chapter_id}/versions/{version}/restore")
def restore_version(chapter_id: str, version: int, db: Session = Depends(get_db), user=Depends(current_user)):
    c = db.get(models.Chapter, chapter_id)
    if not c: raise HTTPException(404, "Chapter not found")
    own_storyteller(db, user, c.storyteller_id)
    v = db.query(models.ChapterVersion).filter_by(chapter_id=c.id, version=version).first()
    if not v: raise HTTPException(404, "Version not found")
    _ensure_baseline(db, c)
    c.title, c.summary, c.body_markdown, c.source_text = v.title, v.summary, v.body_markdown, v.source_text
    c.audio_key = None
    db.commit(); db.refresh(c)
    _snapshot(db, c, f"Restored version {version}")
    return chapter_dict(c, db)


def chapter_recordings(db, c):
    """All recordings that are answers to this chapter/question, oldest first.
    Includes legacy rows: the chapter's original recording, recordings linked
    via chapter_id (append/follow-up rounds), and recordings for the same
    prompt+storyteller made before chapter linking existed."""
    seen, out = set(), []
    q = db.query(models.Recording).filter_by(storyteller_id=c.storyteller_id)
    rows = q.all()
    for r in rows:
        if (r.chapter_id == c.id or r.id == c.recording_id
                or (c.prompt_id and r.prompt_id == c.prompt_id)
                or (c.family_question_id and r.family_question_id == c.family_question_id)):
            if r.id not in seen:
                seen.add(r.id); out.append(r)
    return sorted(out, key=lambda r: r.created_at or r.id)

def _answer_dict(db, c, r, idx):
    t = (db.query(models.Transcript).filter_by(recording_id=r.id)
           .order_by(models.Transcript.created_at.desc()).first())
    return {"recording_id": r.id, "round": idx + 1,
            "is_original": r.id == c.recording_id or idx == 0,
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "duration_seconds": r.duration_seconds, "mime_type": r.mime_type,
            "transcript": t.text if t else "",
            "transcript_provider": t.provider if t else None,
            "audio_path": f"/chapters/{c.id}/answers/{r.id}/audio"}

@router.get("/chapters/{chapter_id}/answers")
def list_chapter_answers(chapter_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    """Original recorded answer(s) + transcript for each round (owner/family)."""
    from .access import chapter_access
    c, st, role = chapter_access(db, user, chapter_id)
    recs = chapter_recordings(db, c)
    prompt = db.get(models.Prompt, c.prompt_id) if c.prompt_id else None
    return {"chapter_id": c.id, "prompt_id": c.prompt_id,
            "question": prompt.question_en if prompt else "",
            "role": role, "source_text": c.source_text or "",
            "answers": [_answer_dict(db, c, r, i) for i, r in enumerate(recs)]}

@router.get("/chapters/{chapter_id}/answers/{recording_id}/audio")
def chapter_answer_audio(chapter_id: str, recording_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    from .access import chapter_access
    c, st, role = chapter_access(db, user, chapter_id)
    rec = next((r for r in chapter_recordings(db, c) if r.id == recording_id), None)
    if not rec: raise HTTPException(404, "Recording not found for this chapter")
    return Response(storage.get(rec.storage_key), media_type=rec.mime_type,
                    headers={"Cache-Control": "private, max-age=3600"})

@router.get("/storytellers/{storyteller_id}/journey")
def journey_progress(storyteller_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    """Real answered state per guided question for this storyteller."""
    st = own_storyteller(db, user, storyteller_id)
    chapters = (db.query(models.Chapter).filter_by(storyteller_id=st.id)
                  .order_by(models.Chapter.created_at).all())
    by_prompt = {}
    for c in chapters:
        if c.prompt_id and c.prompt_id not in by_prompt:
            by_prompt[c.prompt_id] = c
    progress = {}
    q = db.query(models.Prompt).filter(
        (models.Prompt.owner_id.is_(None)) | (models.Prompt.owner_id == user.id))
    for p in q.all():
        c = by_prompt.get(p.id)
        recs = chapter_recordings(db, c) if c else [
            r for r in db.query(models.Recording)
                .filter_by(storyteller_id=st.id, prompt_id=p.id).all()]
        progress[p.id] = {
            "answered": bool(c), "chapter_id": c.id if c else None,
            "chapter_title": c.title if c else None,
            "answers_count": len(recs),
            "is_custom": bool(p.owner_id),
            "updated_at": c.updated_at.isoformat() if c and c.updated_at else None}
    return {"storyteller_id": st.id,
            "answered_count": sum(1 for v in progress.values() if v["answered"]),
            "total": len(progress), "progress": progress}

@router.delete("/chapters/{chapter_id}")
def delete_chapter(chapter_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    c = db.get(models.Chapter, chapter_id)
    if not c: raise HTTPException(404, "Chapter not found")
    own_storyteller(db, user, c.storyteller_id)
    db.query(models.ChapterVersion).filter_by(chapter_id=c.id).delete()
    db.delete(c); db.commit()
    return {"deleted": True}

@router.post("/books")
def create_book(body: schemas.BookIn, db: Session = Depends(get_db), user=Depends(current_user)):
    own_storyteller(db, user, body.storyteller_id)
    book = models.Book(**body.model_dump()); db.add(book); db.commit(); db.refresh(book)
    return {"id": book.id, "title": book.title, "subtitle": book.subtitle}

@router.get("/books/{book_id}/export")
def export_book(book_id: str, format: str = "markdown", db: Session = Depends(get_db), user=Depends(current_user)):
    book = db.get(models.Book, book_id)
    if not book: raise HTTPException(404, "Book not found")
    st = own_storyteller(db, user, book.storyteller_id)
    chapters = db.query(models.Chapter).filter_by(storyteller_id=st.id).order_by(models.Chapter.sort_order).all()
    if format == "html":
        body = "".join(f"<h2>{c.title}</h2>" + "".join(f"<p>{p}</p>" for p in c.body_markdown.split("\n\n")) for c in chapters)
        return HTMLResponse(f"<html><head><meta charset='utf-8'><title>{book.title}</title></head>"
                            f"<body><h1>{book.title}</h1><p><em>{book.subtitle}</em></p>{body}</body></html>")
    md = f"# {book.title}\n\n_{book.subtitle}_\n\n" + "\n\n".join(f"## {c.title}\n\n{c.body_markdown}" for c in chapters)
    return PlainTextResponse(md, media_type="text/markdown")

@router.post("/books/{book_id}/shares")
def share_book(book_id: str, body: schemas.ShareIn, db: Session = Depends(get_db), user=Depends(current_user)):
    book = db.get(models.Book, book_id)
    if not book: raise HTTPException(404, "Book not found")
    own_storyteller(db, user, book.storyteller_id)
    share = models.Share(book_id=book.id, email=body.email, role=body.role)
    db.add(share); db.commit(); db.refresh(share)
    return {"id": share.id, "email": share.email, "role": share.role, "invite_token": share.token}
