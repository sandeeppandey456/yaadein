from contextlib import contextmanager
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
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
              "prompts": {"translations": "JSON DEFAULT '{}'", "owner_id": "VARCHAR"},
              "users": {"google_sub": "VARCHAR", "email_verified": "BOOLEAN DEFAULT FALSE",
                        "token_version": "INTEGER DEFAULT 0"},
              "storytellers": {"whatsapp_phone": "VARCHAR DEFAULT ''"},
              "recordings": {"prompt_id": "VARCHAR", "chapter_id": "VARCHAR",
                             "family_question_id": "VARCHAR", "client_id": "VARCHAR"},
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
        # Helpful indexes for existing DBs (fresh DBs get them from the models).
        for ddl in (
            "CREATE INDEX IF NOT EXISTS ix_recordings_client_id ON recordings (client_id)",
            "CREATE INDEX IF NOT EXISTS ix_recordings_family_question_id ON recordings (family_question_id)",
            "CREATE INDEX IF NOT EXISTS ix_prompts_owner_id ON prompts (owner_id)",
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email_lower ON users (lower(email))",
        ):
            try:
                conn.execute(text(ddl))
            except Exception:
                pass  # e.g. legacy mixed-case duplicates; auth normalises on next login


def _validate_production_config():
    """Never silently run production on ephemeral SQLite/local disk or a default secret."""
    if not settings.is_production:
        return
    problems = []
    if settings.database_url.startswith("sqlite"):
        problems.append("DATABASE_URL must point at Postgres (Neon/Supabase) in production")
    if not settings.s3_bucket:
        problems.append("S3_BUCKET (with S3_ENDPOINT/credentials) is required in production; "
                        "local disk is ephemeral on serverless")
    if settings.jwt_secret in ("", "dev-only-change-me", "dev-secret-change-me", "change-me-to-a-long-random-string"):
        problems.append("JWT_SECRET must be set to a strong random value in production")
    if problems:
        raise RuntimeError("Invalid production configuration: " + "; ".join(problems))


@contextmanager
def _schema_init_lock():
    """Serialize first-run schema/seed work across concurrent serverless cold starts.

    Postgres DDL is not safe to run simultaneously (CREATE TABLE races raise
    duplicate pg_type errors). A session-level advisory lock keeps startup
    idempotent without adding an external migration step.
    """
    if not settings.database_url.startswith("postgresql"):
        yield
        return
    key = 0x59414144  # "YAAD"
    with engine.connect() as lock_conn:
        lock_conn.execute(text("SELECT pg_advisory_lock(:key)"), {"key": key})
        lock_conn.commit()
        try:
            yield
        finally:
            try:
                lock_conn.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": key})
                lock_conn.commit()
            except Exception:
                lock_conn.rollback()


@app.on_event("startup")
def startup():
    _validate_production_config()
    with _schema_init_lock():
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
