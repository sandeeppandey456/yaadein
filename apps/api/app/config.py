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
    # Google Sign-In (OAuth web client ID; empty disables /auth/google)
    google_client_id: str = os.getenv("GOOGLE_CLIENT_ID", "")
    refresh_grace_seconds: int = int(os.getenv("REFRESH_GRACE_SECONDS", str(24 * 3600)))
    # WhatsApp Q&A channel: provider meta|twilio|mock (default mock = log + wa.me link)
    whatsapp_provider: str = os.getenv("WHATSAPP_PROVIDER", "mock").lower()
    meta_whatsapp_token: str = os.getenv("META_WHATSAPP_TOKEN", "")
    meta_whatsapp_phone_number_id: str = os.getenv("META_WHATSAPP_PHONE_NUMBER_ID", "")
    meta_whatsapp_verify_token: str = os.getenv("META_WHATSAPP_VERIFY_TOKEN", "")
    meta_whatsapp_app_secret: str = os.getenv("META_WHATSAPP_APP_SECRET", "")
    meta_whatsapp_template: str = os.getenv("META_WHATSAPP_TEMPLATE", "")  # approved template for outside 24h window
    meta_graph_version: str = os.getenv("META_GRAPH_VERSION", "v21.0")
    twilio_account_sid: str = os.getenv("TWILIO_ACCOUNT_SID", "")
    twilio_auth_token: str = os.getenv("TWILIO_AUTH_TOKEN", "")
    twilio_whatsapp_from: str = os.getenv("TWILIO_WHATSAPP_FROM", "")  # e.g. whatsapp:+14155238886

    @property
    def is_production(self) -> bool:
        return (os.getenv("VERCEL", "").lower() in ("1", "true", "yes")
                or os.getenv("APP_ENV", "").lower() in ("production", "prod")
                or os.getenv("ENVIRONMENT", "").lower() in ("production", "prod"))

settings = Settings()
# Normalise Neon/Supabase URLs for SQLAlchemy + psycopg3
if settings.database_url.startswith("postgres://"):
    settings.database_url = settings.database_url.replace("postgres://", "postgresql+psycopg://", 1)
elif settings.database_url.startswith("postgresql://"):
    settings.database_url = settings.database_url.replace("postgresql://", "postgresql+psycopg://", 1)
