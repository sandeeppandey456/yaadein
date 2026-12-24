# Yaadein — your life, in your voice 📖🎙️

A Remento-like life-story platform: people answer gentle guided questions about their life
(childhood, family, school, first job, love, struggles, turning points, wisdom) by **voice**,
in English, Hindi or Hinglish. Recordings are transcribed and edited into **publish-worthy
book chapters**, presented as a realistic keepsake book you can flip through — and **listen
to in the storyteller's own cloned voice** (with explicit consent).

**Everything runs end-to-end with zero API keys** in mock/demo mode. Add keys to switch each
AI stage to a real provider — independently.

## Architecture

```mermaid
flowchart LR
  subgraph Client
    WEB[Next.js web app<br/>apps/web]
    MOB[Expo mobile app<br/>apps/mobile]
  end
  subgraph API[FastAPI · apps/api]
    AUTH[Auth JWT]
    PROMPTS[Guided prompt bank<br/>45 questions, EN+HI+TA/TE/BN/MR core]
    PIPE[Story pipeline]
    REG[Provider registry]
  end
  DB[(Postgres Neon/Supabase<br/>SQLite in dev)]
  STORE[(Object storage<br/>S3/R2/local)]
  WEB --> API; MOB -.-> API
  API --> DB; API --> STORE
  PIPE --> REG
  REG --> STT[Transcription<br/>Groq/Sarvam/Whisper/…]
  REG --> LLM[Chapter writer LLM<br/>Gemini/Groq/OpenAI/…]
  REG --> TTS[Voice clone + TTS<br/>ElevenLabs/Sarvam/…]
```

Story flow: `prompt → record (MediaRecorder) → upload → transcribe → LLM chapter →
book spread reader → listen in own voice → export/share/print`.

## Run locally

```bash
# Backend (terminal 1)
cd apps/api
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/uvicorn app.main:app --reload --port 8000   # docs at http://localhost:8000/docs

# Frontend (terminal 2)
cd apps/web && npm install && npm run dev              # http://localhost:3000

# Or everything with Postgres:
docker compose up
```

Tests: `cd apps/api && .venv/bin/python -m pytest -q` · Build: `cd apps/web && npm run build`

## Provider matrix (all optional — mock is the default)

Selection order: per-request > saved user preference (`PUT /settings/providers`, Settings UI
dropdowns) > env default (`LLM_PROVIDER`/`STT_PROVIDER`/`TTS_PROVIDER`) > first configured > mock.
Catalogue + configured status: `GET /providers`.

### Chapter writing / follow-ups (LLM)
| Provider | Env var | Free tier | Get a key |
|---|---|---|---|
| Google Gemini | `GEMINI_API_KEY` | Generous free tier | aistudio.google.com |
| Groq | `GROQ_API_KEY` | Free tier, very fast | console.groq.com |
| OpenRouter | `OPENROUTER_API_KEY` | Many `:free` models | openrouter.ai |
| Cerebras | `CEREBRAS_API_KEY` | Free tier | cloud.cerebras.ai |
| Mistral | `MISTRAL_API_KEY` | Free experiment plan | console.mistral.ai |
| Together | `TOGETHER_API_KEY` | Signup credits | api.together.ai |
| OpenAI | `OPENAI_API_KEY` | Paid | platform.openai.com |
| Anthropic | `ANTHROPIC_API_KEY` | Paid, best prose | console.anthropic.com |
| xAI Grok | `XAI_API_KEY` | Paid | console.x.ai |
| Ollama | — (local) | Free, self-hosted | ollama.com |

All except Anthropic use one generic OpenAI-compatible adapter (`app/providers/registry.py`).

### Transcription (speech → text)
| Provider | Env var | Notes |
|---|---|---|
| Groq Whisper | `GROQ_API_KEY` | Free tier, whisper-large-v3-turbo |
| **Sarvam AI** | `SARVAM_API_KEY` | **Best for Hindi + 10 Indian languages**, free credits — dashboard.sarvam.ai |
| Deepgram | `DEEPGRAM_API_KEY` | $200 free credit, nova-2 |
| AssemblyAI | `ASSEMBLYAI_API_KEY` | Free tier, diarisation |
| OpenAI Whisper | `OPENAI_API_KEY` | ~$0.006/min, great Hinglish |
| faster-whisper | — | Free, local (`pip install faster-whisper`) |

### Voice cloning / TTS (listen in my voice)
| Provider | Env var | Cloning? | Notes |
|---|---|---|---|
| ElevenLabs | `ELEVENLABS_API_KEY` | ✅ | Best cloning; free ~10k chars/mo |
| Cartesia | `CARTESIA_API_KEY` | ✅ | Fast, free tier |
| PlayHT | `PLAYHT_API_KEY` (+`PLAYHT_USER_ID`) | ✅ | Free tier |
| **Sarvam AI** | `SARVAM_API_KEY` | — | Hindi/Indian-language TTS (bulbul) |
| OpenAI TTS | `OPENAI_API_KEY` | — | Natural preset voices |
| Piper / Coqui XTTS | — | XTTS ✅ | Free, self-hosted |

**Recommended free stack:** Gemini or Groq (chapters) + Groq Whisper or Sarvam (transcription)
+ ElevenLabs free tier (voice). Estimated cost at scale: ~₹15–60 per finished chapter
(transcription + LLM + TTS), mostly TTS.

### Voice-consent safeguards
Cloning requires `consent_given=true` recorded against the storyteller (own voice only),
enforced in `app/routers/voice.py`; synthesis is refused without a consented profile.
Consent text is versioned (`GET /voice/consent-text`) and withdrawable by deleting the profile.

## Environment variables
See `apps/api/.env.example` and `apps/web/.env.example`. Key ones: `DATABASE_URL`
(SQLite default; Neon/Supabase Postgres URL in prod), `JWT_SECRET`, `CORS_ORIGINS`,
provider keys above, `S3_BUCKET`/`S3_ENDPOINT` for object storage (local disk otherwise),
`NEXT_PUBLIC_API_URL` for the frontend.

## Deployment

**Frontend → Vercel** (root `vercel.json` already points at `apps/web`):
import the repo in Vercel, set `NEXT_PUBLIC_API_URL` to your API URL, deploy.

**Backend — two options:**
1. *Separate service (recommended):* Railway/Render/Fly using `apps/api/Dockerfile`;
   set `DATABASE_URL` (Neon free Postgres), `JWT_SECRET`, provider keys, `S3_BUCKET`
   (Cloudflare R2 / Supabase Storage, S3-compatible; `pip install boto3`).
2. *Vercel Python function:* deploy `apps/api` as its own Vercel project
   (`apps/api/vercel.json` + `api/index.py` shim included). Serverless disk is ephemeral,
   so Postgres + S3 storage are mandatory in this mode; long transcriptions may hit
   function timeouts — prefer option 1 for production.

**Database:** Neon or Supabase free Postgres; paste the connection string as `DATABASE_URL`
(SSL URLs are normalised automatically). Tables auto-create on startup; use Alembic
(`apps/api/alembic/README.md`) for managed migrations.

CI: `.github/workflows/ci.yml` runs backend pytest + frontend build on every push/PR.

## Roadmap — status
- ✅ Mobile app (React Native/Expo) reusing this API — `apps/mobile` (Home/Journey/Record/Book; see its README). Push notifications for the weekly question: next.
- ✅ Weekly prompt delivery by email/WhatsApp ("one question every Sunday, Papa") — settings UI, `POST /weekly-prompts/run` for a scheduler, or `python -m app.weekly_job`. Email via SMTP env vars (mock-logged without them); WhatsApp via wa.me deep link.
- ✅ Family invites: relatives accept an invite link, read/listen, comment on chapters, and suggest questions (`/family` page; shares table extended with status/accepted user).
- ✅ Print-on-demand hardcover export — `GET /books/{id}/print.pdf` (6×9in interior, page numbers) + `GET /books/{id}/cover.pdf` (full wrap, spine from page count), via reportlab; buttons on My Book.
- ✅ Audiobook export — `GET /books/{id}/audiobook?format=mp3` (ffmpeg concat) or `format=zip` (per-chapter audio + M3U playlist). Mock silence until a consented voice profile is enrolled. M4B chapters: next.
- ✅ More languages: Tamil, Telugu, Bengali, Marathi translations for the 9 core journey questions (one per life stage) + language selector; Sarvam voices already in the provider registry. Remaining 36 questions fall back to English/Hindi.
- ✅ Adaptive interviewer: after a recording becomes a chapter, the LLM follow-up question is shown and can be answered by voice (web + mobile).
- ✅ Frontend auth wired to the API (register/login, token storage, demo fallback when logged out or backend unreachable); recording upload → transcribe → chapter flow live when logged in.

### Next
- 📲 Mobile push notifications + offline recording queue; EAS store builds
- 🎧 M4B audiobook with chapter markers; print order integration with an Indian printer
- 🌐 Translate the full 45-question bank; per-storyteller language for narration
