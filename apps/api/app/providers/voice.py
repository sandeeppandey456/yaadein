"""Voice cloning + TTS via registry: ElevenLabs/Cartesia/PlayHT (cloning), OpenAI TTS,
Sarvam (Indian languages), local Piper/XTTS, mock.
SAFEGUARD: enrolment/synthesis require a consented profile for the storyteller's OWN voice
(enforced in routers/voice.py)."""
import base64, io, os, struct, httpx
from . import registry

def _silent_wav(seconds=1.0, rate=16000):
    n = int(seconds * rate); buf = io.BytesIO()
    buf.write(b"RIFF" + struct.pack("<I", 36 + n*2) + b"WAVEfmt " +
              struct.pack("<IHHIIHH", 16, 1, 1, rate, rate*2, 2, 16) +
              b"data" + struct.pack("<I", n*2) + b"\x00\x00" * n)
    return buf.getvalue()

def enrol_voice(name, sample_bytes_list, provider=None):
    pid, key = registry.resolve_tts(provider)
    try:
        if pid == "elevenlabs":
            files = [("files", (f"sample{i}.mp3", b)) for i, b in enumerate(sample_bytes_list)]
            with httpx.Client(timeout=120) as c:
                r = c.post("https://api.elevenlabs.io/v1/voices/add", headers={"xi-api-key": key},
                           data={"name": name}, files=files); r.raise_for_status()
                return {"provider": pid, "provider_voice_id": r.json()["voice_id"]}
        if pid == "cartesia":
            with httpx.Client(timeout=120) as c:
                r = c.post("https://api.cartesia.ai/voices/clone",
                           headers={"X-API-Key": key, "Cartesia-Version": "2024-06-10"},
                           files={"clip": ("sample.mp3", sample_bytes_list[0])},
                           data={"name": name, "language": "hi"}); r.raise_for_status()
                return {"provider": pid, "provider_voice_id": r.json()["id"]}
        if pid == "playht":
            with httpx.Client(timeout=120) as c:
                r = c.post("https://api.play.ht/api/v2/cloned-voices/instant",
                           headers={"Authorization": f"Bearer {key}", "X-User-Id": os.getenv("PLAYHT_USER_ID", "")},
                           files={"sample_file": ("sample.mp3", sample_bytes_list[0])},
                           data={"voice_name": name}); r.raise_for_status()
                return {"provider": pid, "provider_voice_id": r.json()["id"]}
    except Exception:
        pass
    return {"provider": "mock", "provider_voice_id": f"mock-voice-{abs(hash(name)) % 10**8}"}

def synthesise(text, provider_voice_id, provider=None, language="hi-IN"):
    pid, key = registry.resolve_tts(provider)
    try:
        if pid == "elevenlabs" and not provider_voice_id.startswith("mock-"):
            with httpx.Client(timeout=120) as c:
                r = c.post(f"https://api.elevenlabs.io/v1/text-to-speech/{provider_voice_id}",
                           headers={"xi-api-key": key},
                           json={"text": text[:5000], "model_id": "eleven_multilingual_v2"})
                r.raise_for_status(); return r.content, "audio/mpeg"
        if pid == "openai-tts":
            with httpx.Client(timeout=120) as c:
                r = c.post("https://api.openai.com/v1/audio/speech", headers={"Authorization": f"Bearer {key}"},
                           json={"model": "tts-1", "voice": "nova", "input": text[:4000]})
                r.raise_for_status(); return r.content, "audio/mpeg"
        if pid == "sarvam":
            with httpx.Client(timeout=120) as c:
                r = c.post("https://api.sarvam.ai/text-to-speech", headers={"api-subscription-key": key},
                           json={"text": text[:1500], "target_language_code": language,
                                 "speaker": "anushka", "model": "bulbul:v2"})
                r.raise_for_status()
                return base64.b64decode(r.json()["audios"][0]), "audio/wav"
        if pid == "cartesia" and not provider_voice_id.startswith("mock-"):
            with httpx.Client(timeout=120) as c:
                r = c.post("https://api.cartesia.ai/tts/bytes",
                           headers={"X-API-Key": key, "Cartesia-Version": "2024-06-10"},
                           json={"model_id": "sonic-2", "transcript": text[:5000],
                                 "voice": {"mode": "id", "id": provider_voice_id},
                                 "output_format": {"container": "mp3", "sample_rate": 44100, "bit_rate": 128000}})
                r.raise_for_status(); return r.content, "audio/mpeg"
    except Exception:
        pass
    return _silent_wav(), "audio/wav"
