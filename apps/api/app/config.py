import os
from dataclasses import dataclass

@dataclass
class Settings:
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./yaadein.db")
    jwt_secret: str = os.getenv("JWT_SECRET", "dev-only-change-me")
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    anthropic_api_key: str = os.getenv("ANTHROPIC_API_KEY", "")
    elevenlabs_api_key: str = os.getenv("ELEVENLABS_API_KEY", "")
    storage_dir: str = os.getenv("STORAGE_DIR", "./storage")
    s3_bucket: str = os.getenv("S3_BUCKET", "")
    cors_origins: str = os.getenv("CORS_ORIGINS", "http://localhost:3000")
    public_web_url: str = os.getenv("PUBLIC_WEB_URL", "http://localhost:3000")
    smtp_host: str = os.getenv("SMTP_HOST", "")
    smtp_port: int = int(os.getenv("SMTP_PORT", "587"))
    smtp_username: str = os.getenv("SMTP_USERNAME", "")
    smtp_password: str = os.getenv("SMTP_PASSWORD", "")
    smtp_from: str = os.getenv("SMTP_FROM", "Yaadein <yaadein@localhost>")
    smtp_use_tls: bool = os.getenv("SMTP_USE_TLS", "true").lower() != "false"

settings = Settings()
# Normalise Neon/Supabase URLs for SQLAlchemy + psycopg3
if settings.database_url.startswith("postgres://"):
    settings.database_url = settings.database_url.replace("postgres://", "postgresql+psycopg://", 1)
elif settings.database_url.startswith("postgresql://"):
    settings.database_url = settings.database_url.replace("postgresql://", "postgresql+psycopg://", 1)
