import uuid
from datetime import datetime, timezone
from sqlalchemy import String, Text, ForeignKey, Boolean, Integer, DateTime, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .db import Base

def uid(): return str(uuid.uuid4())
def now(): return datetime.now(timezone.utc)

class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    email: Mapped[str] = mapped_column(String, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String, default="")  # empty for Google-only users
    google_sub: Mapped[str | None] = mapped_column(String, unique=True, nullable=True, index=True)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    token_version: Mapped[int] = mapped_column(Integer, default=0)  # bump to revoke all sessions
    name: Mapped[str] = mapped_column(String, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Storyteller(Base):
    __tablename__ = "storytellers"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    display_name: Mapped[str] = mapped_column(String)
    relation: Mapped[str] = mapped_column(String, default="self")  # self|mother|father|grandparent...
    birth_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    language: Mapped[str] = mapped_column(String, default="en")  # en|hi|hinglish|...
    whatsapp_phone: Mapped[str] = mapped_column(String, default="")  # digits with country code, e.g. 919876543210
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Prompt(Base):
    __tablename__ = "prompts"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    slug: Mapped[str] = mapped_column(String, unique=True, index=True)
    owner_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    stage: Mapped[str] = mapped_column(String, index=True)
    question_en: Mapped[str] = mapped_column(Text)
    question_hi: Mapped[str] = mapped_column(Text, default="")
    follow_ups: Mapped[list] = mapped_column(JSON, default=list)
    translations: Mapped[dict] = mapped_column(JSON, default=dict)  # {ta,te,bn,mr,...}
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

class PromptSession(Base):
    __tablename__ = "prompt_sessions"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    storyteller_id: Mapped[str] = mapped_column(ForeignKey("storytellers.id"), index=True)
    prompt_id: Mapped[str] = mapped_column(ForeignKey("prompts.id"))
    status: Mapped[str] = mapped_column(String, default="started")  # started|recorded|chapter_created
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Recording(Base):
    __tablename__ = "recordings"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    storyteller_id: Mapped[str] = mapped_column(ForeignKey("storytellers.id"), index=True)
    prompt_session_id: Mapped[str | None] = mapped_column(ForeignKey("prompt_sessions.id"), nullable=True)
    prompt_id: Mapped[str | None] = mapped_column(ForeignKey("prompts.id"), nullable=True, index=True)
    family_question_id: Mapped[str | None] = mapped_column(String, nullable=True, index=True)
    chapter_id: Mapped[str | None] = mapped_column(String, nullable=True, index=True)  # chapter this answer belongs to (plain id, set on create/append)
    client_id: Mapped[str | None] = mapped_column(String, nullable=True, index=True)  # idempotency key for offline/retry uploads
    storage_key: Mapped[str] = mapped_column(String)
    mime_type: Mapped[str] = mapped_column(String, default="audio/webm")
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Transcript(Base):
    __tablename__ = "transcripts"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    recording_id: Mapped[str] = mapped_column(ForeignKey("recordings.id"), index=True)
    text: Mapped[str] = mapped_column(Text)
    language: Mapped[str] = mapped_column(String, default="en")
    provider: Mapped[str] = mapped_column(String, default="mock")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Chapter(Base):
    __tablename__ = "chapters"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    storyteller_id: Mapped[str] = mapped_column(ForeignKey("storytellers.id"), index=True)
    recording_id: Mapped[str | None] = mapped_column(ForeignKey("recordings.id"), nullable=True)
    prompt_id: Mapped[str | None] = mapped_column(ForeignKey("prompts.id"), nullable=True)
    stage: Mapped[str] = mapped_column(String, default="life")
    title: Mapped[str] = mapped_column(String)
    body_markdown: Mapped[str] = mapped_column(Text)
    summary: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String, default="draft")  # draft|published
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    audio_key: Mapped[str | None] = mapped_column(String, nullable=True)  # synthesised narration
    source_text: Mapped[str] = mapped_column(Text, default="")  # latest answer/transcript behind the chapter
    family_question_id: Mapped[str | None] = mapped_column(String, nullable=True, index=True)  # plain id: avoids FK cycle with family_questions
    # Public original-audio sharing (QR in printed book): off until owner enables.
    audio_share_token: Mapped[str | None] = mapped_column(String, unique=True, nullable=True, index=True)
    audio_share_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)

class VoiceProfile(Base):
    __tablename__ = "voice_profiles"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    storyteller_id: Mapped[str] = mapped_column(ForeignKey("storytellers.id"), unique=True, index=True)
    provider: Mapped[str] = mapped_column(String, default="mock")
    provider_voice_id: Mapped[str] = mapped_column(String, default="")
    # Safeguard: cloning is only allowed for the storyteller's OWN voice with explicit consent.
    consent_given: Mapped[bool] = mapped_column(Boolean, default=False)
    consent_text_version: Mapped[str] = mapped_column(String, default="")
    sample_recording_ids: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Book(Base):
    __tablename__ = "books"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    storyteller_id: Mapped[str] = mapped_column(ForeignKey("storytellers.id"), index=True)
    title: Mapped[str] = mapped_column(String)
    subtitle: Mapped[str] = mapped_column(String, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Share(Base):
    __tablename__ = "shares"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    book_id: Mapped[str] = mapped_column(ForeignKey("books.id"), index=True)
    email: Mapped[str] = mapped_column(String)
    role: Mapped[str] = mapped_column(String, default="viewer")  # viewer|contributor
    status: Mapped[str] = mapped_column(String, default="invited")  # invited|accepted|revoked
    accepted_user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    token: Mapped[str] = mapped_column(String, unique=True, default=uid)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class ProviderPreference(Base):
    __tablename__ = "provider_preferences"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), unique=True, index=True)
    llm_provider: Mapped[str] = mapped_column(String, default="mock")
    llm_model: Mapped[str] = mapped_column(String, default="")
    transcription_provider: Mapped[str] = mapped_column(String, default="mock")
    tts_provider: Mapped[str] = mapped_column(String, default="mock")


class ChapterComment(Base):
    __tablename__ = "chapter_comments"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    chapter_id: Mapped[str] = mapped_column(ForeignKey("chapters.id"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class FamilyQuestion(Base):
    """Questions relatives suggest for the storyteller."""
    __tablename__ = "family_questions"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    book_id: Mapped[str] = mapped_column(ForeignKey("books.id"), index=True)
    asked_by_user_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    question: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String, default="open")  # open|asked|answered|dismissed
    asked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    answered_chapter_id: Mapped[str | None] = mapped_column(String, nullable=True)  # plain id: avoids FK cycle
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class WeeklyPromptSetting(Base):
    __tablename__ = "weekly_prompt_settings"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    storyteller_id: Mapped[str] = mapped_column(ForeignKey("storytellers.id"), unique=True, index=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    channel: Mapped[str] = mapped_column(String, default="email")  # email|whatsapp|both
    weekday: Mapped[int] = mapped_column(Integer, default=6)  # Mon=0 ... Sun=6
    email: Mapped[str] = mapped_column(String, default="")
    phone: Mapped[str] = mapped_column(String, default="")  # for WhatsApp deep link, digits with country code
    language: Mapped[str] = mapped_column(String, default="en")
    last_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

class WeeklyPromptDelivery(Base):
    __tablename__ = "weekly_prompt_deliveries"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    storyteller_id: Mapped[str] = mapped_column(ForeignKey("storytellers.id"), index=True)
    prompt_id: Mapped[str | None] = mapped_column(ForeignKey("prompts.id"), nullable=True)
    family_question_id: Mapped[str | None] = mapped_column(ForeignKey("family_questions.id"), nullable=True)
    channel: Mapped[str] = mapped_column(String)
    status: Mapped[str] = mapped_column(String)  # sent|mock_logged|link_generated|failed
    detail: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class WhatsAppSession(Base):
    """Maps a WhatsApp phone number to the storyteller + prompt awaiting an answer."""
    __tablename__ = "whatsapp_sessions"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    phone: Mapped[str] = mapped_column(String, unique=True, index=True)  # digits with country code
    storyteller_id: Mapped[str] = mapped_column(ForeignKey("storytellers.id"), index=True)
    prompt_id: Mapped[str | None] = mapped_column(ForeignKey("prompts.id"), nullable=True)
    family_question_id: Mapped[str | None] = mapped_column(ForeignKey("family_questions.id"), nullable=True)
    status: Mapped[str] = mapped_column(String, default="awaiting_answer")  # awaiting_answer|answered|idle
    last_question_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_answer_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)

class WhatsAppMessage(Base):
    """Audit log of WhatsApp Q&A traffic (inbound answers + outbound questions/replies)."""
    __tablename__ = "whatsapp_messages"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    phone: Mapped[str] = mapped_column(String, index=True)
    storyteller_id: Mapped[str | None] = mapped_column(ForeignKey("storytellers.id"), nullable=True)
    direction: Mapped[str] = mapped_column(String)  # inbound|outbound
    kind: Mapped[str] = mapped_column(String, default="text")  # text|audio|question|reply
    body: Mapped[str] = mapped_column(Text, default="")
    provider: Mapped[str] = mapped_column(String, default="mock")
    status: Mapped[str] = mapped_column(String, default="")  # sent|mock_logged|received|failed
    chapter_id: Mapped[str | None] = mapped_column(ForeignKey("chapters.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class ChapterVersion(Base):
    """Snapshot of a chapter at each edit, so any update can be undone."""
    __tablename__ = "chapter_versions"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    chapter_id: Mapped[str] = mapped_column(ForeignKey("chapters.id"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String)
    summary: Mapped[str] = mapped_column(Text, default="")
    body_markdown: Mapped[str] = mapped_column(Text)
    source_text: Mapped[str] = mapped_column(Text, default="")
    instruction: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Photo(Base):
    """A family photo attached to a storyteller and optionally a chapter.
    'Tell me about this picture' turns one into a guided prompt."""
    __tablename__ = "photos"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    storyteller_id: Mapped[str] = mapped_column(ForeignKey("storytellers.id"), index=True)
    chapter_id: Mapped[str | None] = mapped_column(ForeignKey("chapters.id"), nullable=True, index=True)
    storage_key: Mapped[str] = mapped_column(String)
    mime_type: Mapped[str] = mapped_column(String, default="image/jpeg")
    caption: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class RecordingLink(Base):
    """No-login recording link: a grandparent taps it (e.g. from WhatsApp)
    and records with no password. Token is shown once; only its hash is stored."""
    __tablename__ = "recording_links"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    storyteller_id: Mapped[str] = mapped_column(ForeignKey("storytellers.id"), index=True)
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    token_hash: Mapped[str] = mapped_column(String, unique=True, index=True)
    prompt_id: Mapped[str | None] = mapped_column(ForeignKey("prompts.id"), nullable=True)
    family_question_id: Mapped[str | None] = mapped_column(ForeignKey("family_questions.id"), nullable=True)
    photo_id: Mapped[str | None] = mapped_column(ForeignKey("photos.id"), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    max_uses: Mapped[int] = mapped_column(Integer, default=5)
    uses: Mapped[int] = mapped_column(Integer, default=0)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class ChapterReaction(Base):
    """Family listened / reacted to a chapter ('Rahul listened to your story')."""
    __tablename__ = "chapter_reactions"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    chapter_id: Mapped[str] = mapped_column(ForeignKey("chapters.id"), index=True)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    actor_name: Mapped[str] = mapped_column(String, default="")
    kind: Mapped[str] = mapped_column(String, default="listen")  # listen|heart|clap|tear|laugh
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Notification(Base):
    """In-app notification for the book owner (reactions, new chapters...)."""
    __tablename__ = "notifications"
    id: Mapped[str] = mapped_column(String, primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    storyteller_id: Mapped[str | None] = mapped_column(ForeignKey("storytellers.id"), nullable=True)
    chapter_id: Mapped[str | None] = mapped_column(ForeignKey("chapters.id"), nullable=True)
    kind: Mapped[str] = mapped_column(String, default="reaction")
    message: Mapped[str] = mapped_column(Text)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
