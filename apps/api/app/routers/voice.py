from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session
from ..db import get_db
from .. import models, schemas
from ..security import current_user
from ..providers.voice import VoiceProviderError, voice_ready
from .. import narration
from .stories import own_storyteller

router = APIRouter(tags=["voice"])
CONSENT_TEXT = ("I confirm this is my own voice (or I have the storyteller's explicit permission), "
                "and I consent to Yaadein creating a voice model used only to narrate my own stories.")

@router.get("/voice/consent-text")
def consent_text(): return {"version": "v1", "text": CONSENT_TEXT}

@router.get("/voice/profile")
def voice_profile(storyteller_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    st = own_storyteller(db, user, storyteller_id)
    p = db.query(models.VoiceProfile).filter_by(storyteller_id=st.id).first()
    rec_count = db.query(models.Recording).filter_by(storyteller_id=st.id).count()
    if not p:
        return {"storyteller_id": st.id, "enrolled": False, "consent_given": False,
                "consent_text_version": "", "provider": "mock",
                "provider_voice_id": "", "sample_recording_ids": [],
                "recordings_available": rec_count}
    return {"storyteller_id": st.id, "enrolled": voice_ready(p.provider, p.provider_voice_id),
            "consent_given": bool(p.consent_given),
            "consent_text_version": p.consent_text_version,
            "provider": p.provider, "provider_voice_id": p.provider_voice_id,
            "sample_recording_ids": p.sample_recording_ids or [],
            "recordings_available": rec_count}

@router.post("/voice/enrol")
def enrol(body: schemas.VoiceEnrolIn, db: Session = Depends(get_db), user=Depends(current_user)):
    st = own_storyteller(db, user, body.storyteller_id)
    if not body.consent_given:
        raise HTTPException(403, "Voice cloning requires explicit consent for the storyteller's own voice")
    try:
        profile = narration.ensure_voice_profile(
            db, st, sample_ids=body.sample_recording_ids,
            consent_text_version=body.consent_text_version,
            create_consent=True, force=True, allow_mock=True)
    except VoiceProviderError as e:
        raise HTTPException(502, f"Could not clone the voice: {e}")
    if not profile:
        raise HTTPException(400, "Record at least one story first so we can clone the voice")
    return {"id": profile.id, "provider": profile.provider, "consent_given": True,
            "enrolled": voice_ready(profile.provider, profile.provider_voice_id),
            "sample_recording_ids": profile.sample_recording_ids or []}

@router.post("/chapters/{chapter_id}/listen")
def listen(chapter_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    """Synthesise (or return cached) narration of a chapter in the storyteller's own voice."""
    c = db.get(models.Chapter, chapter_id)
    if not c: raise HTTPException(404, "Chapter not found")
    st = own_storyteller(db, user, c.storyteller_id)
    try:
        profile = narration.ensure_voice_profile(
            db, st, consent_text_version="v1",
            create_consent=False, force=False, allow_mock=False)
    except VoiceProviderError as e:
        raise HTTPException(502, f"Could not clone the storyteller's voice: {e}")
    # If the user already has an explicitly enrolled (mock/dev) profile, use it.
    if not profile:
        p = db.query(models.VoiceProfile).filter_by(storyteller_id=st.id).first()
        if p and p.consent_given and voice_ready(p.provider, p.provider_voice_id):
            profile = p
    if not profile or not profile.consent_given:
        raise HTTPException(403, "No consented voice profile - enrol the storyteller's voice first")
    try:
        audio, mime = narration.get_or_create_narration(
            db, c, allow_auto=True, fallback_preset=True)
    except VoiceProviderError as e:
        raise HTTPException(502, f"Could not generate narration: {e}")
    return Response(audio, media_type=mime,
                    headers={"Cache-Control": "private, max-age=3600"})
