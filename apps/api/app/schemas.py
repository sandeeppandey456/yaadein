from pydantic import BaseModel, EmailStr, Field

class RegisterIn(BaseModel):
    email: EmailStr; password: str = Field(min_length=8); name: str = ""
class LoginIn(BaseModel):
    email: EmailStr; password: str
class StorytellerIn(BaseModel):
    display_name: str; relation: str = "self"; birth_year: int | None = None; language: str = "en"
class SessionIn(BaseModel):
    storyteller_id: str; prompt_id: str
class ChapterFromTranscriptIn(BaseModel):
    storyteller_id: str; transcript: str; prompt_id: str | None = None; stage: str = "life"
class ChapterUpdateIn(BaseModel):
    title: str | None = None; body_markdown: str | None = None; status: str | None = None
    edited_answer: str | None = None  # revised answer/transcript -> LLM regenerates chapter
    instruction: str | None = None    # e.g. "add this detail", "make it shorter"
class ChapterAnswerIn(BaseModel):
    text: str | None = None           # additional written answer to merge in
    recording_id: str | None = None   # or a recording to transcribe and merge
    instruction: str | None = None
class VoiceEnrolIn(BaseModel):
    storyteller_id: str
    consent_given: bool
    consent_text_version: str = "v1"
    sample_recording_ids: list[str] = []
class BookIn(BaseModel):
    storyteller_id: str; title: str; subtitle: str = ""
class ShareIn(BaseModel):
    email: EmailStr; role: str = "viewer"

class ProviderPreferenceIn(BaseModel):
    llm_provider: str = "mock"; llm_model: str = ""
    transcription_provider: str = "mock"; tts_provider: str = "mock"
class FollowupsIn(BaseModel):
    transcript: str; prompt_question: str = ""
    provider: str | None = None; model: str | None = None

class InviteAcceptIn(BaseModel):
    token: str
class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
class FamilyQuestionIn(BaseModel):
    question: str = Field(min_length=3, max_length=1000)
class WeeklyPromptSettingIn(BaseModel):
    storyteller_id: str; enabled: bool = True; channel: str = "email"
    weekday: int = Field(default=6, ge=0, le=6); email: str = ""; phone: str = ""; language: str = "en"
class WeeklyRunIn(BaseModel):
    storyteller_id: str | None = None; force: bool = False

class GoogleLoginIn(BaseModel):
    credential: str  # Google ID token from Google Identity Services
class WhatsAppLinkIn(BaseModel):
    storyteller_id: str; phone: str
class WhatsAppSendQuestionIn(BaseModel):
    storyteller_id: str; phone: str | None = None; prompt_id: str | None = None

class RecordingLinkIn(BaseModel):
    storyteller_id: str
    prompt_id: str | None = None
    family_question_id: str | None = None
    photo_id: str | None = None
    expires_days: int = Field(default=14, ge=1, le=90)
    max_uses: int = Field(default=5, ge=1, le=50)
class AudioShareIn(BaseModel):
    enabled: bool = True
class ReactionIn(BaseModel):
    kind: str = "listen"  # listen|heart|clap|tear|laugh
