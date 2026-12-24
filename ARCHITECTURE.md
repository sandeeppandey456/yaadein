# Yaadein — Architecture

## Monorepo
- `apps/web` — Next.js 15 (App Router, TypeScript): landing, dashboard, guided journey,
  MediaRecorder studio with waveform, keepsake book-spread reader (cover/TOC/title pages/
  two-page spreads/page-turn), chapter reader with listen-in-my-voice, settings with
  provider dropdowns + voice-consent enrolment. Demo mode: seeded data, no keys needed.
- `apps/api` — FastAPI + SQLAlchemy: auth, prompts, story pipeline, provider registry,
  voice enrolment/synthesis, book export/sharing.

## Data model
`users → storytellers (self/parent/grandparent) → prompt_sessions → recordings →
transcripts → chapters`; `voice_profiles` (1 per storyteller, consent-gated);
`books → shares` (family invites); `prompts` (seeded bank, EN+HI, follow-up probes);
`provider_preferences` (per-user LLM/STT/TTS selection).

## Pipeline sequence
```mermaid
sequenceDiagram
  participant U as Storyteller (web)
  participant API as FastAPI
  participant STT as Transcription provider
  participant LLM as Chapter-writer LLM
  participant TTS as Voice provider
  U->>API: GET /prompts/next (guided journey)
  U->>API: POST /recordings (audio upload)
  U->>API: POST /recordings/{id}/transcribe
  API->>STT: audio (registry-selected, mock fallback)
  STT-->>API: transcript
  U->>API: POST /chapters/from-recording/{id}
  API->>LLM: transcript + question (preserve voice, publish-worthy)
  LLM-->>API: {title, summary, body_markdown}
  U->>API: POST /voice/enrol (consent required)
  U->>API: POST /chapters/{id}/listen
  API->>TTS: chapter text + cloned voice id
  TTS-->>U: narration audio (cached on chapter)
```

## Provider registry (`app/providers/registry.py`)
One catalogue for LLM / STT / TTS with env-key detection, free-tier notes and defaults.
Generic OpenAI-compatible adapter covers OpenAI, OpenRouter, Gemini (compat endpoint),
Grok, Groq, Together, Cerebras, Mistral, Ollama; native adapters for Anthropic, Deepgram,
AssemblyAI, Sarvam, ElevenLabs, Cartesia, PlayHT. Every stage falls back to a deterministic
mock when unconfigured or on provider error — a user's story is never lost to an API outage.

## Scaling notes
- Move transcription/chapter/TTS to a job queue (Celery/RQ/Arq) when volume grows; the
  endpoints are already shaped as discrete pipeline steps.
- Store audio in S3/R2 with signed URLs; cache chapter narration (`chapters.audio_key`).
- Postgres (Neon/Supabase) + Alembic migrations; SQLite only for dev/demo.
