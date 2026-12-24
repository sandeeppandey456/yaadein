"""Shared access checks: book owner or accepted family member."""
from fastapi import HTTPException
from .. import models

def book_access(db, user, book_id):
    """Return (book, storyteller, role) where role is owner|viewer|contributor."""
    book = db.get(models.Book, book_id)
    if not book:
        raise HTTPException(404, "Book not found")
    st = db.get(models.Storyteller, book.storyteller_id)
    if st and st.owner_id == user.id:
        return book, st, "owner"
    share = (db.query(models.Share)
             .filter_by(book_id=book.id, accepted_user_id=user.id, status="accepted").first())
    if share:
        return book, st, share.role
    raise HTTPException(404, "Book not found")

def chapter_access(db, user, chapter_id):
    """Owner, or accepted member of any book for the chapter's storyteller."""
    c = db.get(models.Chapter, chapter_id)
    if not c:
        raise HTTPException(404, "Chapter not found")
    st = db.get(models.Storyteller, c.storyteller_id)
    if st and st.owner_id == user.id:
        return c, st, "owner"
    book_ids = [b.id for b in db.query(models.Book).filter_by(storyteller_id=c.storyteller_id)]
    if book_ids:
        share = (db.query(models.Share)
                 .filter(models.Share.book_id.in_(book_ids),
                         models.Share.accepted_user_id == user.id,
                         models.Share.status == "accepted").first())
        if share:
            return c, st, share.role
    raise HTTPException(404, "Chapter not found")
