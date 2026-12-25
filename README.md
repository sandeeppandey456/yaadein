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


## Google Sign-In setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/apis/credentials) →
   create/select a project → **APIs & Services → OAuth consent screen** (External,
   app name "Yaadein", your email) → **Credentials → Create credentials → OAuth client ID**
   → type **Web application**.
2. Under **Authorized JavaScript origins** add:
   `https://yaadein-orcin.vercel.app` and `http://localhost:3000`
   (add any custom domain too). No redirect URI is needed — the frontend uses
   Google Identity Services and posts the ID token to `POST /auth/google`.
3. Copy the **Client ID** and set it in both places (same value):
   - Backend (`yaadein-api` Vercel project): `GOOGLE_CLIENT_ID=<client id>`
   - Frontend (`yaadein` Vercel project): `NEXT_PUBLIC_GOOGLE_CLIENT_ID=<client id>`
4. Redeploy both. The "Continue with Google" button appears on `/login`
   automatically (it is hidden while the env var is unset). The backend verifies
   the ID token against Google's JWKS (`google-auth`), then creates the user or
   links by Google `sub` / verified email, and returns the usual Yaadein JWT.
   No client secret is needed for this flow.

## WhatsApp sharing + Q&A channel

**Sharing (no setup):** chapter, book and family-invite pages have
"Share on WhatsApp" buttons (wa.me links with prefilled text) plus a native
Web Share sheet fallback on mobile.

**Q&A channel:** link a storyteller's number in **Settings → WhatsApp questions**,
send them the next guided question, and their WhatsApp reply — text or voice
note — becomes a book chapter automatically; Yaadein then replies with a
confirmation and the next question. Endpoints: `POST /whatsapp/link`,
`GET /whatsapp/status`, `POST /whatsapp/send-question`,
`GET|POST /webhooks/whatsapp` (Meta), `POST /webhooks/whatsapp/twilio`.
Default `WHATSAPP_PROVIDER=mock`: outbound messages are logged and a wa.me link
is returned for manual sending — the full flow works with zero keys.

### Meta WhatsApp Business Platform (Cloud API)
1. Create an app at [developers.facebook.com](https://developers.facebook.com) →
   add the **WhatsApp** product → link/create a WhatsApp Business Account and a
   phone number (a free test number is provided for development).
2. From **WhatsApp → API Setup** copy the **access token** (create a permanent
   System User token for production) and the **Phone number ID**.
3. **WhatsApp → Configuration → Webhook:** callback URL
   `https://yaadein-api-nine.vercel.app/webhooks/whatsapp`, verify token = any
   secret string you choose; subscribe to the **messages** field.
4. Set env vars on the `yaadein-api` project and redeploy:
   `WHATSAPP_PROVIDER=meta`, `META_WHATSAPP_TOKEN`, `META_WHATSAPP_PHONE_NUMBER_ID`,
   `META_WHATSAPP_VERIFY_TOKEN` (same string as step 3),
   `META_WHATSAPP_APP_SECRET` (App → Settings → Basic; enables webhook signature checks).
5. **24-hour window / templates:** free-form text can only be sent within 24h of
   the storyteller's last message. To start a conversation outside that window,
   create an approved template (WhatsApp Manager → Message templates) with one
   body variable `{{1}}` for the question, and set `META_WHATSAPP_TEMPLATE=<name>`;
   `send-question` then uses the template. Replies and follow-up questions inside
   the window stay free-form.

### Twilio WhatsApp (alternative)
1. In the [Twilio Console](https://console.twilio.com) enable WhatsApp
   (sandbox for testing: join code + `whatsapp:+14155238886`; production needs an
   approved sender).
2. Messaging → Settings → WhatsApp sandbox / sender: set the inbound webhook to
   `POST https://yaadein-api-nine.vercel.app/webhooks/whatsapp/twilio`.
3. Set env vars and redeploy: `WHATSAPP_PROVIDER=twilio`, `TWILIO_ACCOUNT_SID`,
   `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM=whatsapp:+<your sender>`.
   Inbound signature verification (`X-Twilio-Signature`) is enforced when the
   auth token is set. Same 24-hour window rule; use Twilio Content templates
   outside it.

## Editing chapters
Every chapter can be updated at any time: `PATCH /chapters/{id}` with
`edited_answer` and/or `instruction` regenerates title/summary/body via the
configured LLM (mock is deterministic), `POST /chapters/{id}/answers` merges a
new written/recorded answer in, and every change is snapshotted in
`chapter_versions` (`GET /chapters/{id}/versions`,
`POST /chapters/{id}/versions/{version}/restore`). Owner-only; cached
narration is invalidated on update. UI: chapter page → "Update this chapter".

## Review fixes + engagement features
- ✅ **Demo recordings are never lost** — a logged-out (or offline) recording is
  kept in IndexedDB on the device and auto-uploaded → transcribed → chapter
  right after login/register/Google sign-in. UI copy says exactly that.
- ✅ **Answered questions don't repeat** — the web/mobile recorders send
  `prompt_id`; chapter creation marks the prompt answered per storyteller;
  `/prompts/next`, weekly delivery and WhatsApp all skip answered questions.
- ✅ **Follow-up answers merge** into the original chapter via
  `POST /chapters/{id}/answers` (web + mobile), never a separate chapter.
- ✅ **Family questions first** — weekly email/WhatsApp and the WhatsApp Q&A
  channel send unanswered family-suggested questions before the prompt bank,
  phrased “Priya wants to know: …”, tracked open → asked → answered.
- ✅ **No-login recording link** — owner creates a signed, expiring, revocable,
  use-limited link (Settings → “No-login recording link”); a grandparent taps
  `/r/{token}` from WhatsApp, sees one question, and records or writes with no
  password. Rate-limited; owner is notified. Only the token hash is stored.
- ✅ **Photos** — upload per storyteller/chapter (S3/local), “Tell me about
  this picture” recording links, photos in the book reader and print PDF.
- ✅ **Original audio** — “🎧 Hear them say it” plays the storyteller's actual
  recording on the chapter page. Print PDF can embed a QR code per chapter
  (`print.pdf?qr_audio=true`, owner consent) linking to `/listen/{token}`;
  sharing is off by default and revocable per chapter.
- ✅ **Shareable story card** — `GET /chapters/{id}/card.png` (1080×1350,
  quote + photo) downloadable from the chapter page, with WhatsApp share.
- ✅ **Family reactions** — listen/heart/clap/tear/laugh per chapter; the owner
  gets dashboard notifications (“Rahul listened to your story”) plus an
  optional WhatsApp/email nudge via the weekly-prompt contact.

> Production note: set `PUBLIC_WEB_URL` on the API to the real web origin
> (e.g. `https://yaadein-orcin.vercel.app`) so recording links, QR codes and
> weekly emails point at the right place.

## Roadmap — status
- ✅ Mobile app (React Native/Expo) reusing this API — `apps/mobile` (Home/Journey/Record/Book; see its README). Push notifications for the weekly question: next.
- ✅ Weekly prompt delivery by email/WhatsApp ("one question every Sunday, Papa") — settings UI, `POST /weekly-prompts/run` for a scheduler, or `python -m app.weekly_job`. Email via SMTP env vars (mock-logged without them); WhatsApp via wa.me deep link.
- ✅ Family invites: relatives accept an invite link, read/listen, comment on chapters, and suggest questions (`/family` page; shares table extended with status/accepted user).
- ✅ Print-on-demand hardcover export — `GET /books/{id}/print.pdf` (6×9in interior, page numbers) + `GET /books/{id}/cover.pdf` (full wrap, spine from page count), via reportlab; buttons on My Book.
- ✅ Audiobook export — `GET /books/{id}/audiobook?format=mp3` (ffmpeg concat) or `format=zip` (per-chapter audio + M3U playlist). Mock silence until a consented voice profile is enrolled. M4B chapters: next.
- ✅ More languages: Tamil, Telugu, Bengali, Marathi translations for the 9 core journey questions (one per life stage) + language selector; Sarvam voices already in the provider registry. Remaining 36 questions fall back to English/Hindi.
- ✅ Adaptive interviewer: after a recording becomes a chapter, the LLM follow-up question is shown and can be answered by voice (web + mobile).
- ✅ Google Sign-In (`POST /auth/google`, ID-token verification, create/link user; GIS button on `/login`, hidden until `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set — see setup above).
- ✅ WhatsApp sharing (wa.me + Web Share) on chapter/book/family pages, and a WhatsApp Q&A channel: send guided questions, text/voice-note answers become chapters via Meta Cloud API or Twilio webhooks (mock provider by default — see setup above).
- ✅ Frontend auth wired to the API (register/login, token storage, demo fallback when logged out or backend unreachable); recording upload → transcribe → chapter flow live when logged in.

### Next
- 📲 Mobile push notifications + offline recording queue; EAS store builds
- 🎧 M4B audiobook with chapter markers; print order integration with an Indian printer
- 🌐 Translate the full 45-question bank; per-storyteller language for narration

## Your answers, per question
- Chapter page: **Your recorded answer(s)** — listen to the original voice for
  every round (original + later additions, with dates), transcript expandable
  under each recording (`GET /chapters/{id}/answers` + authenticated audio).
- Journey: real answered state when logged in (`GET /storytellers/{id}/journey`);
  each question shows ✅ Answered / ○ Not answered yet with **Add answer**
  (record or write more, merged into the chapter), **Update answer**
  (edit/re-record + regenerate), Read chapter, and Listen/transcript actions.
