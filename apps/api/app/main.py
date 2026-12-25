from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from .config import settings
from .db import Base, engine, SessionLocal
from . import models  # noqa: F401  (register tables)
from .routers import auth, prompts, stories, voice, providers, family, weekly, exports, whatsapp, engagement

app = FastAPI(title="Yaadein API", version="0.1.0",
              description="Life stories in your own voice: guided prompts -> recording -> transcript -> chapter -> narration.")
from .providers.chapter_writer import LLMUnavailable
@app.exception_handler(LLMUnavailable)
async def llm_unavailable(request: Request, exc: LLMUnavailable):
    # Recording/transcript are already saved; tell the user to retry rather
    # than silently saving a copy-pasted transcript as the chapter.
    return JSONResponse(status_code=502, content={"detail":
        "Chapter writing failed — all AI providers are unavailable right now. "
        "Your recording and transcript are saved; please try creating the chapter again in a few minutes."})
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins.split(","),
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

def _ensure_columns():
    """Lightweight additive migration for existing DBs (new columns only)."""
    from sqlalchemy import inspect, text
    wanted = {
              "prompts": {"translations": "JSON DEFAULT '{}'"},
              "users": {"google_sub": "VARCHAR"},
              "storytellers": {"whatsapp_phone": "VARCHAR DEFAULT ''"},
              "recordings": {"prompt_id": "VARCHAR", "chapter_id": "VARCHAR"},
              "chapters": {"source_text": "TEXT DEFAULT ''", "family_question_id": "VARCHAR",
                           "audio_share_token": "VARCHAR", "audio_share_enabled": "BOOLEAN DEFAULT FALSE"},
              "family_questions": {"asked_at": "TIMESTAMP", "answered_chapter_id": "VARCHAR"},
              "whatsapp_sessions": {"family_question_id": "VARCHAR"},
              "weekly_prompt_deliveries": {"family_question_id": "VARCHAR"},
              "shares": {"status": "VARCHAR DEFAULT 'invited'",
                         "accepted_user_id": "VARCHAR", "accepted_at": "TIMESTAMP"}}
    insp = inspect(engine)
    with engine.begin() as conn:
        for table, cols in wanted.items():
            if not insp.has_table(table):
                continue
            have = {c["name"] for c in insp.get_columns(table)}
            for name, ddl in cols.items():
                if name not in have:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))
        # family-question deliveries have no bank prompt: relax NOT NULL (Postgres)
        try:
            if insp.has_table("weekly_prompt_deliveries"):
                conn.execute(text("ALTER TABLE weekly_prompt_deliveries ALTER COLUMN prompt_id DROP NOT NULL"))
        except Exception:
            pass

@app.on_event("startup")
def startup():
    Base.metadata.create_all(engine)
    _ensure_columns()
    db = SessionLocal()
    try: prompts.seed_prompts(db)
    finally: db.close()

@app.get("/health")
def health():
    return {"status": "ok", "service": "yaadein-api",
            "providers": {"transcription": __import__("os").getenv("STT_PROVIDER", "mock"),
                          "chapter_writer": __import__("os").getenv("LLM_PROVIDER", "mock"),
                          "voice": "elevenlabs" if settings.elevenlabs_api_key else "mock",
                          "storage": "s3" if settings.s3_bucket else "local"}}

app.include_router(auth.router)
app.include_router(prompts.router)
app.include_router(stories.router)
app.include_router(voice.router)
app.include_router(providers.router)
app.include_router(family.router)
app.include_router(weekly.router)
app.include_router(exports.router)
app.include_router(whatsapp.router)
app.include_router(engagement.router)
