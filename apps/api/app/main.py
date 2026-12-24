from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .config import settings
from .db import Base, engine, SessionLocal
from . import models  # noqa: F401  (register tables)
from .routers import auth, prompts, stories, voice, providers

app = FastAPI(title="Yaadein API", version="0.1.0",
              description="Life stories in your own voice: guided prompts -> recording -> transcript -> chapter -> narration.")
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins.split(","),
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

@app.on_event("startup")
def startup():
    Base.metadata.create_all(engine)
    db = SessionLocal()
    try: prompts.seed_prompts(db)
    finally: db.close()

@app.get("/health")
def health():
    return {"status": "ok", "service": "yaadein-api",
            "providers": {"transcription": "openai-whisper" if settings.openai_api_key else "mock",
                          "chapter_writer": "openai" if settings.openai_api_key else ("anthropic" if settings.anthropic_api_key else "mock"),
                          "voice": "elevenlabs" if settings.elevenlabs_api_key else "mock",
                          "storage": "s3" if settings.s3_bucket else "local"}}

app.include_router(auth.router)
app.include_router(prompts.router)
app.include_router(stories.router)
app.include_router(voice.router)
app.include_router(providers.router)
