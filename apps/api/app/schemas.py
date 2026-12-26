from pydantic import BaseModel, EmailStr, Field, field_validator

def _norm_email(v):
    return (str(v) or "").strip().lower()

class RegisterIn(BaseModel):
    email: EmailStr; password: str = Field(min_length=8, max_length=128); name: str = Field(default="", max_length=120)

    @field_validator("email")
    @classmethod
    def norm_email(cls, v): return _norm_email(v)

class LoginIn(BaseModel):
    email: EmailStr; password: str = Field(max_length=128)

    @field_validator("email")
    @classmethod
    def norm_email(cls, v): return _norm_email(v)

class ProfileUpdateIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)

class SetPasswordIn(BaseModel):
    password: str = Field(min_length=8, max_length=128)
    current_password: str | None = Field(default=None, max_length=128)

class ForgotPasswordIn(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def norm_email(cls, v): return _norm_email(v)

class ResetPasswordIn(BaseModel):
    token: str
    password: str = Field(min_length=8, max_length=128)

class TokenIn(BaseModel):
    token: str

class StorytellerIn(BaseModel):
    display_name: str; relation: str = "self"; birth_year: int | None = None; language: str = "en"

class StorytellerEnsureIn(BaseModel):
    display_name: str = ""
    relation: str = "self"
    language: str = "en"

class StorytellerUpdateIn(BaseModel):
    display_name: str | None = None
    relation: str | None = None
    language: str | None = None
    birth_year: int | None = None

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

    @field_validator("email")
    @classmethod
    def norm_email(cls, v): return _norm_email(v)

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
class CustomPromptIn(BaseModel):
    question: str = Field(min_length=3, max_length=1000)
    stage: str
    question_hi: str = Field(default="", max_length=1000)
    language: str = "en"
class CustomPromptUpdateIn(BaseModel):
    question: str | None = Field(default=None, min_length=3, max_length=1000)
    stage: str | None = None
    question_hi: str | None = Field(default=None, max_length=1000)
    language: str = "en"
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
