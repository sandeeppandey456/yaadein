from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from ..db import get_db
from .. import models, schemas
from ..security import current_user
from ..providers import registry, chapter_writer

router = APIRouter(tags=["providers"])

@router.get("/providers")
def providers():
    """Catalogue of LLM / transcription / TTS providers, configured status and free tiers."""
    return registry.catalogue()

@router.get("/settings/providers")
def get_prefs(db: Session = Depends(get_db), user=Depends(current_user)):
    p = db.query(models.ProviderPreference).filter_by(user_id=user.id).first()
    if not p: return {"llm_provider": "mock", "llm_model": "", "transcription_provider": "mock", "tts_provider": "mock"}
    return {k: getattr(p, k) for k in ("llm_provider", "llm_model", "transcription_provider", "tts_provider")}

@router.put("/settings/providers")
def put_prefs(body: schemas.ProviderPreferenceIn, db: Session = Depends(get_db), user=Depends(current_user)):
    p = db.query(models.ProviderPreference).filter_by(user_id=user.id).first() or models.ProviderPreference(user_id=user.id)
    for k, v in body.model_dump().items(): setattr(p, k, v)
    db.add(p); db.commit()
    return body.model_dump()

def prefs_for(db, user):
    p = db.query(models.ProviderPreference).filter_by(user_id=user.id).first()
    return p

@router.post("/prompts/followups")
def followups(body: schemas.FollowupsIn, db: Session = Depends(get_db), user=Depends(current_user)):
    p = prefs_for(db, user)
    return chapter_writer.generate_followups(body.transcript, body.prompt_question,
        provider=body.provider or (p.llm_provider if p else None),
        model=body.model or (p.llm_model if p and p.llm_model else None))
