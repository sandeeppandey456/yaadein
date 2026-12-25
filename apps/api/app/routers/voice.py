from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session
from ..db import get_db
from .. import models, schemas
from ..security import current_user
from ..providers import voice as voice_provider, storage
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
    if not p:
        return {"storyteller_id": st.id, "enrolled": False, "consent_given": False,
                "consent_text_version": "", "provider": "mock",
                "provider_voice_id": "", "sample_recording_ids": []}
    return {"storyteller_id": st.id, "enrolled": bool(p.provider_voice_id),
            "consent_given": bool(p.consent_given),
            "consent_text_version": p.consent_text_version,
            "provider": p.provider, "provider_voice_id": p.provider_voice_id,
            "sample_recording_ids": p.sample_recording_ids or []}

@router.post("/voice/enrol")
def enrol(body: schemas.VoiceEnrolIn, db: Session = Depends(get_db), user=Depends(current_user)):
    st = own_storyteller(db, user, body.storyteller_id)
    if not body.consent_given:
        raise HTTPException(403, "Voice cloning requires explicit consent for the storyteller's own voice")
    samples = []
    for rid in body.sample_recording_ids:
        rec = db.get(models.Recording, rid)
        if rec and rec.storyteller_id == st.id:
            samples.append(storage.get(rec.storage_key))
    result = voice_provider.enrol_voice(st.display_name, samples)
    profile = db.query(models.VoiceProfile).filter_by(storyteller_id=st.id).first() or models.VoiceProfile(storyteller_id=st.id)
    profile.provider = result["provider"]; profile.provider_voice_id = result["provider_voice_id"]
    profile.consent_given = True; profile.consent_text_version = body.consent_text_version
    profile.sample_recording_ids = body.sample_recording_ids
    db.add(profile); db.commit(); db.refresh(profile)
    return {"id": profile.id, "provider": profile.provider, "consent_given": True}

@router.post("/chapters/{chapter_id}/listen")
def listen(chapter_id: str, db: Session = Depends(get_db), user=Depends(current_user)):
    """Synthesise (or return cached) narration of a chapter in the storyteller's own voice."""
    c = db.get(models.Chapter, chapter_id)
    if not c: raise HTTPException(404, "Chapter not found")
    own_storyteller(db, user, c.storyteller_id)
    profile = db.query(models.VoiceProfile).filter_by(storyteller_id=c.storyteller_id).first()
    if not profile or not profile.consent_given:
        raise HTTPException(403, "No consented voice profile — enrol the storyteller's voice first")
    if c.audio_key:
        return Response(storage.get(c.audio_key), media_type="audio/wav")
    audio, mime = voice_provider.synthesise(f"{c.title}. {c.body_markdown}", profile.provider_voice_id)
    c.audio_key = storage.put(audio, suffix=".wav" if mime == "audio/wav" else ".mp3")
    db.commit()
    return Response(audio, media_type=mime)
