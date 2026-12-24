from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from fastapi.responses import PlainTextResponse, HTMLResponse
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

def chapter_dict(c): return {"id": c.id, "storyteller_id": c.storyteller_id, "stage": c.stage,
    "title": c.title, "body_markdown": c.body_markdown, "summary": c.summary,
    "status": c.status, "sort_order": c.sort_order, "has_audio": bool(c.audio_key)}

@router.post("/storytellers")
def create_storyteller(body: schemas.StorytellerIn, db: Session = Depends(get_db), user=Depends(current_user)):
    st = models.Storyteller(owner_id=user.id, **body.model_dump())
    db.add(st); db.commit(); db.refresh(st)
    return {"id": st.id, "display_name": st.display_name, "relation": st.relation, "language": st.language}

@router.get("/storytellers")
def list_storytellers(db: Session = Depends(get_db), user=Depends(current_user)):
    return [{"id": s.id, "display_name": s.display_name, "relation": s.relation, "language": s.language}
            for s in db.query(models.Storyteller).filter_by(owner_id=user.id)]

@router.post("/recordings")
async def upload_recording(storyteller_id: str = Form(...), prompt_session_id: str | None = Form(None),
                           file: UploadFile = File(...), db: Session = Depends(get_db), user=Depends(current_user)):
    st = own_storyteller(db, user, storyteller_id)
    data = await file.read()
    key = storage.put(data, suffix=".webm")
    rec = models.Recording(storyteller_id=st.id, prompt_session_id=prompt_session_id,
                           storage_key=key, mime_type=file.content_type or "audio/webm")
    db.add(rec); db.commit(); db.refresh(rec)
    return {"id": rec.id, "storage_key": key}

@router.post("/recordings/{recording_id}/transcribe")
def transcribe_recording(recording_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    rec = db.get(models.Recording, recording_id)
    if not rec: raise HTTPException(404, "Recording not found")
    own_storyteller(db, user, rec.storyteller_id)
    from .providers import prefs_for
    pref = prefs_for(db, user)
    result = transcription.transcribe(storage.get(rec.storage_key), rec.storage_key,
                                      provider=pref.transcription_provider if pref else None)
    t = models.Transcript(recording_id=rec.id, text=result["text"],
                          language=result["language"], provider=result["provider"])
    db.add(t); db.commit(); db.refresh(t)
    return {"id": t.id, "text": t.text, "provider": t.provider}

def _make_chapter(db, st, transcript_text, prompt_id, stage, recording_id=None, user=None):
    prompt = db.get(models.Prompt, prompt_id) if prompt_id else None
    from .providers import prefs_for
    pref = prefs_for(db, user) if user else None
    written = chapter_writer.write_chapter(transcript_text, prompt.question_en if prompt else "", st.display_name,
        provider=pref.llm_provider if pref else None,
        model=(pref.llm_model or None) if pref else None)
    count = db.query(models.Chapter).filter_by(storyteller_id=st.id).count()
    ch = models.Chapter(storyteller_id=st.id, recording_id=recording_id, prompt_id=prompt_id,
                        stage=prompt.stage if prompt else stage, title=written["title"],
                        body_markdown=written["body_markdown"], summary=written.get("summary", ""),
                        sort_order=count)
    db.add(ch); db.commit(); db.refresh(ch)
    return ch

@router.post("/chapters/from-recording/{recording_id}")
def chapter_from_recording(recording_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    rec = db.get(models.Recording, recording_id)
    if not rec: raise HTTPException(404, "Recording not found")
    st = own_storyteller(db, user, rec.storyteller_id)
    t = db.query(models.Transcript).filter_by(recording_id=rec.id).order_by(models.Transcript.created_at.desc()).first()
    if not t: raise HTTPException(400, "Transcribe the recording first")
    prompt_id = None
    if rec.prompt_session_id:
        sess = db.get(models.PromptSession, rec.prompt_session_id)
        if sess:
            prompt_id = sess.prompt_id; sess.status = "chapter_created"; db.commit()
    return chapter_dict(_make_chapter(db, st, t.text, prompt_id, "life", rec.id, user=user))

@router.post("/chapters/from-transcript")
def chapter_from_transcript(body: schemas.ChapterFromTranscriptIn, db: Session = Depends(get_db), user=Depends(current_user)):
    st = own_storyteller(db, user, body.storyteller_id)
    return chapter_dict(_make_chapter(db, st, body.transcript, body.prompt_id, body.stage, user=user))

@router.get("/chapters")
def list_chapters(storyteller_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    own_storyteller(db, user, storyteller_id)
    return [chapter_dict(c) for c in db.query(models.Chapter)
            .filter_by(storyteller_id=storyteller_id).order_by(models.Chapter.sort_order)]

@router.get("/chapters/{chapter_id}")
def get_chapter(chapter_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    c = db.get(models.Chapter, chapter_id)
    if not c: raise HTTPException(404, "Chapter not found")
    own_storyteller(db, user, c.storyteller_id)
    return chapter_dict(c)

@router.patch("/chapters/{chapter_id}")
def update_chapter(chapter_id: str, body: schemas.ChapterUpdateIn, db: Session = Depends(get_db), user=Depends(current_user)):
    c = db.get(models.Chapter, chapter_id)
    if not c: raise HTTPException(404, "Chapter not found")
    own_storyteller(db, user, c.storyteller_id)
    for k, v in body.model_dump(exclude_none=True).items(): setattr(c, k, v)
    db.commit(); db.refresh(c)
    return chapter_dict(c)

@router.delete("/chapters/{chapter_id}")
def delete_chapter(chapter_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    c = db.get(models.Chapter, chapter_id)
    if not c: raise HTTPException(404, "Chapter not found")
    own_storyteller(db, user, c.storyteller_id)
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
