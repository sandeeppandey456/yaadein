"""Family invites, members, chapter comments and relative-suggested questions."""
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..config import settings
from ..db import get_db
from .. import models, schemas
from ..security import current_user, normalize_email
from .access import book_access, chapter_access
from .stories import own_storyteller

router = APIRouter(tags=["family"])

def share_dict(s):
    return {"id": s.id, "book_id": s.book_id, "email": s.email, "role": s.role,
            "status": s.status, "invite_token": s.token,
            "invite_url": f"{settings.public_web_url.rstrip('/')}/family?token={s.token}",
            "accepted_user_id": s.accepted_user_id}

@router.post("/books/{book_id}/invites")
def invite(book_id: str, body: schemas.ShareIn, db: Session = Depends(get_db), user=Depends(current_user)):
    book, st, role = book_access(db, user, book_id)
    if role != "owner":
        raise HTTPException(403, "Only the book owner can invite family")
    if body.role not in ("viewer", "contributor"):
        raise HTTPException(400, "role must be viewer or contributor")
    existing = db.query(models.Share).filter_by(book_id=book.id, email=body.email).first()
    if existing and existing.status != "revoked":
        return share_dict(existing)
    share = existing or models.Share(book_id=book.id, email=normalize_email(body.email))
    share.role, share.status = body.role, "invited"
    db.add(share); db.commit(); db.refresh(share)
    return share_dict(share)

@router.get("/books/{book_id}/members")
def members(book_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    book, st, role = book_access(db, user, book_id)
    owner = db.get(models.User, st.owner_id)
    out = [{"email": owner.email if owner else "", "name": owner.name if owner else "",
            "role": "owner", "status": "accepted"}]
    for s in db.query(models.Share).filter_by(book_id=book.id).order_by(models.Share.created_at):
        member = db.get(models.User, s.accepted_user_id) if s.accepted_user_id else None
        out.append({**share_dict(s), "name": member.name if member else ""})
    return out

@router.delete("/books/{book_id}/invites/{share_id}")
def revoke(book_id: str, share_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    book, st, role = book_access(db, user, book_id)
    if role != "owner":
        raise HTTPException(403, "Only the book owner can revoke invites")
    s = db.get(models.Share, share_id)
    if not s or s.book_id != book.id:
        raise HTTPException(404, "Invite not found")
    s.status = "revoked"; db.commit()
    return {"revoked": True}

@router.get("/invites/{token}")
def invite_preview(token: str, db: Session = Depends(get_db)):
    s = db.query(models.Share).filter_by(token=token).first()
    if not s or s.status == "revoked":
        raise HTTPException(404, "Invite not found or revoked")
    book = db.get(models.Book, s.book_id)
    st = db.get(models.Storyteller, book.storyteller_id) if book else None
    return {"book_title": book.title if book else "", "storyteller": st.display_name if st else "",
            "email": s.email, "role": s.role, "status": s.status}

@router.post("/invites/accept")
def accept(body: schemas.InviteAcceptIn, db: Session = Depends(get_db), user=Depends(current_user)):
    s = db.query(models.Share).filter_by(token=body.token).first()
    if not s or s.status == "revoked":
        raise HTTPException(404, "Invite not found or revoked")
    if s.status == "accepted" and s.accepted_user_id not in (None, user.id):
        raise HTTPException(409, "Invite already accepted by someone else")
    s.status = "accepted"; s.accepted_user_id = user.id
    s.accepted_at = datetime.now(timezone.utc)
    db.commit(); db.refresh(s)
    book = db.get(models.Book, s.book_id)
    return {**share_dict(s), "book_title": book.title if book else "",
            "storyteller_id": book.storyteller_id if book else None}

@router.get("/books")
def my_books(db: Session = Depends(get_db), user=Depends(current_user)):
    """Books I own plus books shared with me as accepted family."""
    out = []
    own_st = {s.id: s for s in db.query(models.Storyteller).filter_by(owner_id=user.id)}
    for b in db.query(models.Book).all():
        if b.storyteller_id in own_st:
            out.append({"id": b.id, "title": b.title, "subtitle": b.subtitle,
                        "storyteller_id": b.storyteller_id, "role": "owner"})
    for s in db.query(models.Share).filter_by(accepted_user_id=user.id, status="accepted"):
        b = db.get(models.Book, s.book_id)
        if b and all(o["id"] != b.id for o in out):
            out.append({"id": b.id, "title": b.title, "subtitle": b.subtitle,
                        "storyteller_id": b.storyteller_id, "role": s.role})
    return out

@router.get("/chapters/{chapter_id}/comments")
def list_comments(chapter_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    chapter_access(db, user, chapter_id)
    out = []
    for c in (db.query(models.ChapterComment).filter_by(chapter_id=chapter_id)
              .order_by(models.ChapterComment.created_at)):
        author = db.get(models.User, c.user_id)
        out.append({"id": c.id, "body": c.body, "author_name": author.name or author.email if author else "",
                    "author_id": c.user_id, "created_at": c.created_at.isoformat()})
    return out

@router.post("/chapters/{chapter_id}/comments")
def add_comment(chapter_id: str, body: schemas.CommentIn, db: Session = Depends(get_db), user=Depends(current_user)):
    chapter_access(db, user, chapter_id)
    c = models.ChapterComment(chapter_id=chapter_id, user_id=user.id, body=body.body.strip())
    db.add(c); db.commit(); db.refresh(c)
    return {"id": c.id, "body": c.body, "author_name": user.name or user.email,
            "created_at": c.created_at.isoformat()}

@router.delete("/chapters/{chapter_id}/comments/{comment_id}")
def delete_comment(chapter_id: str, comment_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    c, st, role = chapter_access(db, user, chapter_id)
    comment = db.get(models.ChapterComment, comment_id)
    if not comment or comment.chapter_id != chapter_id:
        raise HTTPException(404, "Comment not found")
    if comment.user_id != user.id and role != "owner":
        raise HTTPException(403, "You can only delete your own comments")
    db.delete(comment); db.commit()
    return {"deleted": True}

@router.get("/books/{book_id}/questions")
def list_questions(book_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    book_access(db, user, book_id)
    out = []
    for q in (db.query(models.FamilyQuestion).filter_by(book_id=book_id)
              .order_by(models.FamilyQuestion.created_at.desc())):
        asker = db.get(models.User, q.asked_by_user_id)
        out.append({"id": q.id, "question": q.question, "status": q.status,
                    "asked_by": asker.name or asker.email if asker else ""})
    return out

@router.post("/books/{book_id}/questions")
def ask_question(book_id: str, body: schemas.FamilyQuestionIn, db: Session = Depends(get_db), user=Depends(current_user)):
    book_access(db, user, book_id)
    q = models.FamilyQuestion(book_id=book_id, asked_by_user_id=user.id, question=body.question.strip())
    db.add(q); db.commit(); db.refresh(q)
    return {"id": q.id, "question": q.question, "status": q.status}
