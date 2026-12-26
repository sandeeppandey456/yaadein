"""Voice cloning + TTS via registry: ElevenLabs/Sarvam/Cartesia/PlayHT (cloning),
OpenAI TTS, Sarvam preset voices, local Piper/XTTS, mock.
SAFEGUARD: enrolment/synthesis require a consented profile for the storyteller's OWN voice
(enforced in narration.py / routers/voice.py).

Cloning providers are kept separate from preset TTS providers: a deployment can use
Sarvam's preset voices as narration fallback and still clone a storyteller's voice
(Sarvam Instant Voice Cloning, ElevenLabs, Cartesia or PlayHT) from their recordings.
"""
import base64, io, os, re, struct, httpx
from . import registry

class VoiceProviderError(RuntimeError):
    """Raised when a real voice provider is configured but fails to clone/narrate."""

# Providers that can create a voice model from the storyteller's own recordings.
CLONE_PROVIDERS = ("elevenlabs", "sarvam", "cartesia", "playht")

def _silent_wav(seconds=1.0, rate=16000):
    n = int(seconds * rate); buf = io.BytesIO()
    buf.write(b"RIFF" + struct.pack("<I", 36 + n*2) + b"WAVEfmt " +
              struct.pack("<IHHIIHH", 16, 1, 1, rate, rate*2, 2, 16) +
              b"data" + struct.pack("<I", n*2) + b"\x00\x00" * n)
    return buf.getvalue()

def _key_for(pid: str) -> str:
    info = registry.TTS_PROVIDERS.get(pid)
    if not info or not info[1]:
        return ""
    return os.getenv(info[1], "")

def clone_provider_candidates(requested: str | None = None) -> list[str]:
    """Configured cloning providers, best first.

    Explicit requested provider first, then dedicated cloning services, the
    deployment TTS default if it supports cloning, and finally Sarvam (which
    offers instant voice cloning alongside its preset TTS voices).
    """
    order = []
    def add(pid):
        pid = (pid or "").lower()
        if pid in CLONE_PROVIDERS and pid not in order and _key_for(pid):
            order.append(pid)
    add(requested)
    add("elevenlabs"); add("cartesia"); add("playht")
    add(os.getenv("TTS_PROVIDER", ""))
    add("sarvam")
    return order

def resolve_clone_provider(requested: str | None = None) -> str:
    candidates = clone_provider_candidates(requested)
    return candidates[0] if candidates else "mock"

def is_real_voice(provider: str | None, provider_voice_id: str | None) -> bool:
    return bool(provider_voice_id and provider in CLONE_PROVIDERS
                and not provider_voice_id.startswith("mock-")
                and (_key_for(provider) or provider in ("cartesia", "playht")))

def voice_ready(provider: str | None, provider_voice_id: str | None) -> bool:
    """True when the profile can be used for narration (real clone or local mock)."""
    if not provider_voice_id:
        return False
    if provider == "mock":
        return True
    return is_real_voice(provider, provider_voice_id)

def _api_error(label: str, r: httpx.Response) -> str:
    detail = ""
    try:
        body = r.json()
        err = body.get("error")
        if isinstance(err, dict):
            detail = err.get("message") or err.get("code") or ""
        elif err:
            detail = str(err)
        if not detail:
            detail = body.get("detail") or body.get("message") or ""
        if isinstance(detail, (dict, list)):
            detail = str(detail)
    except Exception:
        detail = (r.text or "").strip()
    detail = str(detail)[:220]
    return f"{label} returned HTTP {r.status_code}" + (f": {detail}" if detail else "")

def _file_name(i: int, filenames, mime: str = "") -> str:
    if filenames and i < len(filenames) and filenames[i]:
        return filenames[i]
    ext = {"audio/webm": ".webm", "audio/ogg": ".ogg", "audio/opus": ".ogg",
           "audio/mp4": ".m4a", "audio/mpeg": ".mp3", "audio/wav": ".wav",
           "audio/x-wav": ".wav", "audio/x-m4a": ".m4a"}.get(mime, ".mp3")
    return f"sample{i}{ext}"

def _upload_mime(filename: str) -> str:
    ext = os.path.splitext((filename or "").lower())[1]
    return {".webm": "audio/webm", ".wav": "audio/wav", ".ogg": "audio/ogg",
            ".opus": "audio/ogg", ".mp3": "audio/mpeg", ".m4a": "audio/mp4",
            ".aac": "audio/aac", ".flac": "audio/flac"}.get(ext, "audio/webm")

def _decode_b64(value: str, label: str) -> bytes:
    try:
        return base64.b64decode(value)
    except Exception as e:
        raise VoiceProviderError(f"{label} returned invalid audio data") from e

def enrol_voice(name, sample_bytes_list, provider=None, filenames=None, language="en-IN"):
    """Create/update a cloned voice from the storyteller's own recordings.
    Real providers raise on failure instead of silently pretending a mock voice
    was enrolled."""
    samples = [b for b in (sample_bytes_list or []) if b]
    # If an explicit provider was passed that cannot clone, ignore it and resolve a cloner.
    pid = provider if provider in CLONE_PROVIDERS else resolve_clone_provider(provider)
    if pid not in CLONE_PROVIDERS:
        return {"provider": "mock", "provider_voice_id": f"mock-voice-{abs(hash(name)) % 10**8}"}
    key = _key_for(pid)
    if not key:
        return {"provider": "mock", "provider_voice_id": f"mock-voice-{abs(hash(name)) % 10**8}"}
    if not samples:
        raise VoiceProviderError(
            "No voice recordings found yet - record at least one story before enrolling your voice")

    try:
        if pid == "sarvam":
            # Sarvam Instant Voice Cloning: reference clip (10-15s recommended,
            # 5s minimum) -> saved voice id (svc-...).
            fn = _file_name(0, filenames)
            files = {"file": (fn, samples[0], _upload_mime(fn))}
            data = {"name": (name or "Yaadein storyteller")[:100],
                    "language": language or "en-IN"}
            with httpx.Client(timeout=180) as c:
                r = c.post("https://api.sarvam.ai/voices/create",
                           headers={"api-subscription-key": key},
                           files=files, data=data)
            if r.status_code >= 400:
                raise VoiceProviderError(_api_error("Sarvam voice cloning", r))
            voice_id = ((r.json() or {}).get("data") or {}).get("voice_id")
            if not voice_id:
                raise VoiceProviderError("Sarvam did not return a voice id")
            return {"provider": pid, "provider_voice_id": voice_id}

        if pid == "elevenlabs":
            files = [("files", (_file_name(i, filenames), b))
                     for i, b in enumerate(samples[:10])]
            with httpx.Client(timeout=180) as c:
                r = c.post("https://api.elevenlabs.io/v1/voices/add",
                           headers={"xi-api-key": key},
                           data={"name": (name or "Yaadein storyteller")[:100]},
                           files=files)
            if r.status_code >= 400:
                raise VoiceProviderError(_api_error("ElevenLabs voice cloning", r))
            voice_id = (r.json() or {}).get("voice_id")
            if not voice_id:
                raise VoiceProviderError("ElevenLabs did not return a voice id")
            return {"provider": pid, "provider_voice_id": voice_id}

        if pid == "cartesia":
            fn = _file_name(0, filenames)
            with httpx.Client(timeout=180) as c:
                r = c.post("https://api.cartesia.ai/voices/clone",
                           headers={"X-API-Key": key, "Cartesia-Version": "2024-06-10"},
                           files={"clip": (fn, samples[0], _upload_mime(fn))},
                           data={"name": name or "Yaadein storyteller", "language": "en"})
            if r.status_code >= 400:
                raise VoiceProviderError(_api_error("Cartesia voice cloning", r))
            voice_id = (r.json() or {}).get("id")
            if not voice_id:
                raise VoiceProviderError("Cartesia did not return a voice id")
            return {"provider": pid, "provider_voice_id": voice_id}

        if pid == "playht":
            fn = _file_name(0, filenames)
            with httpx.Client(timeout=180) as c:
                r = c.post("https://api.play.ht/api/v2/cloned-voices/instant",
                           headers={"Authorization": f"Bearer {key}",
                                    "X-User-Id": os.getenv("PLAYHT_USER_ID", "")},
                           files={"sample_file": (fn, samples[0], _upload_mime(fn))},
                           data={"voice_name": name or "Yaadein storyteller"})
            if r.status_code >= 400:
                raise VoiceProviderError(_api_error("PlayHT voice cloning", r))
            voice_id = (r.json() or {}).get("id")
            if not voice_id:
                raise VoiceProviderError("PlayHT did not return a voice id")
            return {"provider": pid, "provider_voice_id": voice_id}
    except VoiceProviderError:
        raise
    except httpx.HTTPError as e:
        raise VoiceProviderError(f"Could not reach the voice cloning service: {e}") from e
    except Exception as e:
        raise VoiceProviderError(f"Voice cloning failed: {e}") from e
    raise VoiceProviderError(f"Provider '{pid}' does not support voice cloning")

def _chunks(text: str, limit: int) -> list[str]:
    """Split long chapters on sentence/word boundaries so the whole chapter is read."""
    text = re.sub(r"\s+", " ", (text or "")).strip()
    if not text:
        return []
    if len(text) <= limit:
        return [text]
    sentences = [s.strip() for s in re.split(r"(?<=[.!?।])\s+", text) if s.strip()]
    chunks, cur = [], ""
    for sentence in sentences:
        if len(sentence) > limit:
            # very long run-on sentence: split on whitespace
            words = sentence.split()
            for word in words:
                if len(cur) + len(word) + 1 > limit and cur:
                    chunks.append(cur.strip()); cur = ""
                cur = (cur + " " + word).strip()
            continue
        if len(cur) + len(sentence) + 1 > limit and cur:
            chunks.append(cur.strip()); cur = ""
        cur = (cur + " " + sentence).strip()
    if cur:
        chunks.append(cur.strip())
    # final guard against a single impossible token
    out = []
    for chunk in chunks:
        while len(chunk) > limit:
            out.append(chunk[:limit]); chunk = chunk[limit:]
        if chunk:
            out.append(chunk)
    return out

def _strip_id3(data: bytes) -> bytes:
    if len(data) >= 10 and data[:3] == b"ID3":
        size = ((data[6] & 0x7f) << 21) | ((data[7] & 0x7f) << 14) | \
               ((data[8] & 0x7f) << 7) | (data[9] & 0x7f)
        return data[10 + size:]
    return data

def _join_mp3(parts: list[bytes]) -> bytes:
    out = bytearray()
    for i, part in enumerate(parts):
        out += part if i == 0 else _strip_id3(part)
    return bytes(out)

def _require_real_audio(audio: bytes, label: str) -> bytes:
    if not audio or len(audio) < 128:
        raise VoiceProviderError(f"{label} returned empty audio")
    return audio

def synthesise(text, provider_voice_id, provider=None, language="hi-IN"):
    """Synthesise full narration text. Real providers raise VoiceProviderError on
    failure so callers never cache a silent placeholder; mock returns silent WAV."""
    text = (text or "").strip()
    if not text:
        raise VoiceProviderError("No text to narrate")
    pid = provider or registry.resolve_tts(None)[0]
    if pid == "mock":
        return _silent_wav(1.0), "audio/wav"

    key = _key_for(pid)
    if pid in CLONE_PROVIDERS:
        if not key:
            raise VoiceProviderError(f"No API key configured for {pid}")
        if not provider_voice_id or provider_voice_id.startswith("mock-"):
            raise VoiceProviderError(
                "This storyteller's voice is not enrolled yet - record a story so we can clone it")

    try:
        if pid == "sarvam":
            if not key:
                raise VoiceProviderError("No API key configured for Sarvam TTS")
            lang = language or "en-IN"
            if provider_voice_id and not provider_voice_id.startswith("mock-"):
                # Cloned voice (svc-...): full chapter split to Sarvam's 1000-char limit.
                parts = []
                with httpx.Client(timeout=180) as c:
                    for chunk in _chunks(text, 950):
                        r = c.post("https://api.sarvam.ai/voices/clone",
                                   headers={"api-subscription-key": key},
                                   data={"voice_id": provider_voice_id, "text": chunk,
                                         "language_code": lang, "output_audio_codec": "mp3"})
                        if r.status_code >= 400:
                            raise VoiceProviderError(_api_error("Sarvam cloned narration", r))
                        body = r.json() or {}
                        encoded = body.get("audio_b64") or body.get("audio") or ""
                        audio = _decode_b64(encoded, "Sarvam cloned narration")
                        parts.append(_require_real_audio(audio, "Sarvam cloned narration"))
                return _join_mp3(parts), "audio/mpeg"
            # Preset Bulbul voice (fallback when the voice is not cloned).
            parts = []
            with httpx.Client(timeout=180) as c:
                for chunk in _chunks(text, 2000):
                    r = c.post("https://api.sarvam.ai/text-to-speech",
                               headers={"api-subscription-key": key},
                               json={"text": chunk, "target_language_code": lang,
                                     "speaker": "shubh", "model": "bulbul:v3",
                                     "output_audio_codec": "mp3"})
                    if r.status_code >= 400:
                        raise VoiceProviderError(_api_error("Sarvam TTS", r))
                    try:
                        encoded = (r.json() or {}).get("audios", [""])[0]
                    except Exception as e:
                        raise VoiceProviderError("Sarvam TTS returned an unexpected response") from e
                    audio = _decode_b64(encoded, "Sarvam TTS")
                    parts.append(_require_real_audio(audio, "Sarvam TTS"))
            return _join_mp3(parts), "audio/mpeg"

        if pid == "elevenlabs":
            parts = []
            for chunk in _chunks(text, 2500):
                with httpx.Client(timeout=180) as c:
                    r = c.post(f"https://api.elevenlabs.io/v1/text-to-speech/{provider_voice_id}",
                               headers={"xi-api-key": key},
                               params={"output_format": "mp3_44100_128"},
                               json={"text": chunk, "model_id": "eleven_multilingual_v2"})
                if r.status_code >= 400:
                    raise VoiceProviderError(_api_error("ElevenLabs narration", r))
                parts.append(_require_real_audio(r.content, "ElevenLabs"))
            return _join_mp3(parts), "audio/mpeg"

        if pid == "openai-tts":
            if not key:
                raise VoiceProviderError("No API key configured for OpenAI TTS")
            parts = []
            for chunk in _chunks(text, 4000):
                with httpx.Client(timeout=180) as c:
                    r = c.post("https://api.openai.com/v1/audio/speech",
                               headers={"Authorization": f"Bearer {key}"},
                               json={"model": "tts-1", "voice": "nova", "input": chunk})
                if r.status_code >= 400:
                    raise VoiceProviderError(_api_error("OpenAI TTS", r))
                parts.append(_require_real_audio(r.content, "OpenAI TTS"))
            return _join_mp3(parts), "audio/mpeg"

        if pid == "cartesia":
            parts = []
            for chunk in _chunks(text, 4000):
                with httpx.Client(timeout=180) as c:
                    r = c.post("https://api.cartesia.ai/tts/bytes",
                               headers={"X-API-Key": key, "Cartesia-Version": "2024-06-10"},
                               json={"model_id": "sonic-2", "transcript": chunk,
                                     "voice": {"mode": "id", "id": provider_voice_id},
                                     "output_format": {"container": "mp3", "sample_rate": 44100,
                                                       "bit_rate": 128000}})
                if r.status_code >= 400:
                    raise VoiceProviderError(_api_error("Cartesia narration", r))
                parts.append(_require_real_audio(r.content, "Cartesia"))
            return _join_mp3(parts), "audio/mpeg"
    except VoiceProviderError:
        raise
    except httpx.HTTPError as e:
        raise VoiceProviderError(f"Could not reach the narration service: {e}") from e
    except Exception as e:
        raise VoiceProviderError(f"Narration failed: {e}") from e
    raise VoiceProviderError(f"Provider '{pid}' does not support narration")
