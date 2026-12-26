"""Print-on-demand PDF (interior + cover) and audiobook export.

Interior: 6x9in trim, print margins, running title, page numbers — ready to
hand to an Indian print-on-demand printer. Cover: full wrap (back+spine+front)
sized from page count. Audiobook: ZIP of per-chapter narration + M3U playlist,
or a single MP3 concatenated with ffmpeg when available.
"""
import io, os, re, shutil, subprocess, tempfile, zipfile
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session
from ..db import get_db
from .. import models, narration
from ..security import current_user
from ..providers import storage
from ..providers.voice import VoiceProviderError
from .access import book_access

router = APIRouter(tags=["exports"])

def _book_and_chapters(db, user, book_id):
    book, st, role = book_access(db, user, book_id)
    chapters = (db.query(models.Chapter).filter_by(storyteller_id=st.id)
                .order_by(models.Chapter.sort_order).all())
    if not chapters:
        raise HTTPException(400, "No chapters yet — record a story first")
    return book, st, chapters

def _esc(text):
    return (text or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

def _slug(text):
    return re.sub(r"[^a-z0-9]+", "-", (text or "yaadein").lower()).strip("-") or "yaadein"

# ---------------------------------------------------------------- print PDF
def build_interior_pdf(book, st, chapters, db=None) -> bytes:
    from reportlab.lib.pagesizes import inch
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
    from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, PageBreak, Image as RLImage, KeepTogether)
    buf = io.BytesIO()
    trim = (6 * inch, 9 * inch)
    doc = SimpleDocTemplate(buf, pagesize=trim,
                            leftMargin=0.75 * inch, rightMargin=0.6 * inch,
                            topMargin=0.7 * inch, bottomMargin=0.7 * inch,
                            title=book.title, author=st.display_name)
    title = ParagraphStyle("t", fontName="Times-Bold", fontSize=30, leading=36, alignment=TA_CENTER)
    sub = ParagraphStyle("s", fontName="Times-Italic", fontSize=14, leading=20, alignment=TA_CENTER)
    h = ParagraphStyle("h", fontName="Times-Bold", fontSize=20, leading=26, spaceAfter=18, alignment=TA_CENTER)
    chap_no = ParagraphStyle("cn", fontName="Helvetica", fontSize=10, leading=14, alignment=TA_CENTER, textColor="#8a5a2b")
    body = ParagraphStyle("b", fontName="Times-Roman", fontSize=12, leading=19, alignment=TA_JUSTIFY, spaceAfter=10)
    toc = ParagraphStyle("toc", fontName="Times-Roman", fontSize=13, leading=24)
    story = [Spacer(1, 1.6 * inch), Paragraph(_esc(book.title), title), Spacer(1, 0.25 * inch),
             Paragraph(_esc(book.subtitle or f"The life story of {st.display_name}"), sub),
             Spacer(1, 0.4 * inch), Paragraph("told in their own voice · Yaadein", sub), PageBreak(),
             Paragraph("Contents", h)]
    story += [Paragraph(f"{i + 1}.&nbsp;&nbsp;{_esc(c.title)}", toc) for i, c in enumerate(chapters)]
    for i, c in enumerate(chapters):
        story += [PageBreak(), Spacer(1, 0.9 * inch),
                  Paragraph(f"CHAPTER {i + 1}", chap_no), Spacer(1, 0.15 * inch),
                  Paragraph(_esc(c.title), h)]
        if c.summary:
            story += [Paragraph(f"<i>{_esc(c.summary)}</i>", sub), Spacer(1, 0.25 * inch)]
        if db is not None:  # family photos make the printed book special
            for ph in db.query(models.Photo).filter_by(chapter_id=c.id).order_by(models.Photo.created_at):
                try:
                    img = RLImage(io.BytesIO(storage.get(ph.storage_key)))
                    scale = min(4.2 * inch / img.imageWidth, 3.4 * inch / img.imageHeight, 1.0)
                    img.drawWidth, img.drawHeight = img.imageWidth * scale, img.imageHeight * scale
                    img.hAlign = "CENTER"
                    block = [img]
                    if ph.caption:
                        block += [Spacer(1, 0.08 * inch), Paragraph(f"<i>{_esc(ph.caption)}</i>", sub)]
                    block.append(Spacer(1, 0.25 * inch))
                    story.append(KeepTogether(block))
                except Exception:
                    pass  # unreadable/HEIC photo must not break the book
        if c.audio_share_enabled and c.audio_share_token and c.recording_id:
            # QR -> hear the storyteller's original recording (owner-enabled)
            try:
                from reportlab.graphics.barcode.qr import QrCodeWidget
                from reportlab.graphics.shapes import Drawing
                from ..config import settings as _settings
                url = f"{_settings.public_web_url.rstrip('/')}/listen/{c.audio_share_token}"
                qr = QrCodeWidget(url); bounds = qr.getBounds()
                size = 1.25 * inch
                d = Drawing(size, size, transform=[size / (bounds[2] - bounds[0]), 0, 0,
                                                   size / (bounds[3] - bounds[1]), 0, 0])
                d.add(qr); d.hAlign = "CENTER"
                story.append(KeepTogether([d, Spacer(1, 0.08 * inch),
                    Paragraph(f"<i>Scan to hear {st.display_name} tell this story</i>", sub),
                    Spacer(1, 0.25 * inch)]))
            except Exception:
                pass
        for para in c.body_markdown.split("\n\n"):
            para = para.strip().lstrip("#").strip()
            if para:
                story.append(Paragraph(_esc(para), body))

    def footer(canvas, doc_):
        canvas.saveState()
        canvas.setFont("Helvetica", 8); canvas.setFillColor("#8a7a63")
        if doc_.page > 2:
            canvas.drawCentredString(trim[0] / 2, 0.45 * inch, str(doc_.page))
            canvas.drawCentredString(trim[0] / 2, trim[1] - 0.45 * inch, book.title.upper()[:60])
        canvas.restoreState()
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue()

def build_cover_pdf(book, st, page_count: int) -> bytes:
    """Full wrap cover: back + spine (from page count) + front, 6x9in trim + bleed."""
    from reportlab.lib.pagesizes import inch
    from reportlab.pdfgen import canvas as pdf_canvas
    spine = max(0.25, page_count * 0.0025) * inch  # ~cream paper estimate
    bleed = 0.125 * inch
    w, h = 6 * inch * 2 + spine + 2 * bleed, 9 * inch + 2 * bleed
    buf = io.BytesIO()
    c = pdf_canvas.Canvas(buf, pagesize=(w, h))
    c.setFillColor("#3d2b1f"); c.rect(0, 0, w, h, stroke=0, fill=1)
    c.setFillColor("#c9974f"); c.rect(bleed + 6 * inch, 0, spine, h, stroke=0, fill=1)
    front_x = bleed + 6 * inch + spine
    c.setFillColor("#f7ecd9"); c.setFont("Times-Bold", 34)
    # simple word-wrap for the title on the front cover
    words, lines, line = book.title.split(), [], ""
    for word in words:
        if c.stringWidth(line + " " + word, "Times-Bold", 34) > 4.6 * inch and line:
            lines.append(line); line = word
        else:
            line = (line + " " + word).strip()
    if line: lines.append(line)
    y = h - 2.2 * inch
    for ln in lines[:5]:
        c.drawCentredString(front_x + 3 * inch, y, ln); y -= 0.55 * inch
    c.setFont("Times-Italic", 15)
    c.drawCentredString(front_x + 3 * inch, y - 0.2 * inch,
                        (book.subtitle or f"The life story of {st.display_name}")[:70])
    c.setFont("Helvetica", 10)
    c.drawCentredString(front_x + 3 * inch, 1.1 * inch, "told in their own voice · YAADEIN")
    c.setFont("Times-Italic", 13)
    c.drawCentredString(bleed + 3 * inch, h - 2.2 * inch, "Every life is a book")
    c.drawCentredString(bleed + 3 * inch, h - 2.6 * inch, "waiting to be told aloud.")
    if spine > 0.45 * inch:
        c.saveState(); c.translate(bleed + 6 * inch + spine / 2, h / 2); c.rotate(90)
        c.setFillColor("#3d2b1f"); c.setFont("Helvetica-Bold", 10)
        c.drawCentredString(0, -3.5, book.title.upper()[:60]); c.restoreState()
    c.showPage(); c.save()
    return buf.getvalue()

@router.get("/books/{book_id}/print.pdf")
def print_interior(book_id: str, qr_audio: bool = False, db: Session = Depends(get_db), user=Depends(current_user)):
    """qr_audio=true is the owner's explicit consent to enable public
    original-audio listening links (QR codes) for chapters in this book."""
    book, st, chapters = _book_and_chapters(db, user, book_id)
    if qr_audio:
        if st.owner_id != user.id:
            raise HTTPException(403, "Only the book owner can enable QR audio sharing")
        import secrets as _secrets
        for c in chapters:
            if c.recording_id:
                if not c.audio_share_token:
                    c.audio_share_token = _secrets.token_urlsafe(24)
                c.audio_share_enabled = True
        db.commit()
    pdf = build_interior_pdf(book, st, chapters, db=db)
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{_slug(book.title)}-interior.pdf"'})

@router.get("/books/{book_id}/cover.pdf")
def print_cover(book_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    book, st, chapters = _book_and_chapters(db, user, book_id)
    # estimate interior pages for spine width (~450 words/page at 6x9)
    words = sum(len(c.body_markdown.split()) for c in chapters)
    pages = max(24, words // 450 + len(chapters) * 2 + 4)
    pdf = build_cover_pdf(book, st, pages)
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{_slug(book.title)}-cover.pdf"'})

# ---------------------------------------------------------------- audiobook
def _chapter_audio(db, c):
    """(bytes, ext) - cached narration, else generate in the storyteller's cloned
    voice (or configured fallback TTS). Never silently emits a 1-second placeholder
    when a real voice/narration provider is configured."""
    try:
        audio, mime = narration.get_or_create_narration(
            db, c, allow_auto=True, fallback_preset=True)
    except VoiceProviderError as e:
        raise HTTPException(502, f"Could not narrate chapter '{c.title}': {e}")
    ext = ".wav" if "wav" in (mime or "") else ".mp3"
    return audio, ext

@router.get("/books/{book_id}/audiobook")
def audiobook(book_id: str, format: str = "zip", db: Session = Depends(get_db), user=Depends(current_user)):
    book, st, chapters = _book_and_chapters(db, user, book_id)
    tracks = [(f"{i + 1:02d}-{_slug(c.title)}", c, *_chapter_audio(db, c)) for i, c in enumerate(chapters)]
    if format == "mp3":
        if all(ext == ".mp3" for _n, _c, _data, ext in tracks):
            # MP3 tracks can be joined directly, so audiobook MP3 works on
            # serverless deployments without an ffmpeg binary.
            from ..providers.voice import _join_mp3
            data = _join_mp3([data for _n, _c, data, _ext in tracks])
            return Response(data, media_type="audio/mpeg",
                            headers={"Content-Disposition": f'attachment; filename="{_slug(book.title)}-audiobook.mp3"'})
        if not shutil.which("ffmpeg"):
            raise HTTPException(501, "ffmpeg not available on server; use format=zip")
        with tempfile.TemporaryDirectory() as td:
            listing = []
            for name, c, data, ext in tracks:
                path = os.path.join(td, name + ext)
                open(path, "wb").write(data)
                listing.append(f"file '{path}'")
            list_path = os.path.join(td, "list.txt")
            open(list_path, "w").write("\n".join(listing))
            out = os.path.join(td, "audiobook.mp3")
            r = subprocess.run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", list_path,
                                "-codec:a", "libmp3lame", "-q:a", "4", out],
                               capture_output=True, timeout=300)
            if r.returncode != 0 or not os.path.exists(out):
                raise HTTPException(500, "Audiobook MP3 conversion failed; use format=zip")
            data = open(out, "rb").read()
        return Response(data, media_type="audio/mpeg",
                        headers={"Content-Disposition": f'attachment; filename="{_slug(book.title)}-audiobook.mp3"'})
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        playlist = ["#EXTM3U", f"#PLAYLIST:{book.title} — {st.display_name}"]
        for name, c, data, ext in tracks:
            z.writestr(name + ext, data)
            playlist += [f"#EXTINF:-1,{c.title}", name + ext]
        z.writestr("playlist.m3u", "\n".join(playlist))
        z.writestr("README.txt", f"{book.title}\n{book.subtitle}\n\n"
                   "Chapter narrations in the storyteller's cloned voice "
                   "(mock placeholder audio appears only when no voice/TTS provider is configured). "
                   "Play in order, or open playlist.m3u.")
    return Response(buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{_slug(book.title)}-audiobook.zip"'})
