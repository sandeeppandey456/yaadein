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
