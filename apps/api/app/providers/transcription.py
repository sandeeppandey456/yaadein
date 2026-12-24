"""Transcription via registry: OpenAI/Groq Whisper (OpenAI-compatible), Deepgram,
AssemblyAI, Sarvam (Indian languages), local faster-whisper, mock."""
import httpx
from . import registry

MOCK_TRANSCRIPT = ("So, uh, the house I grew up in, it was a small house near the railway line in our town. "
    "Every morning my mother would light the chulha and the whole courtyard smelled of wood smoke and chai. "
    "My father left for the factory before sunrise, and I remember the sound of his cycle bell. "
    "We did not have much, but those mornings, I think they made me who I am. "
    "Even today, when I smell wood smoke somewhere, I am eight years old again, sitting on the steps, waiting for my glass of milk.")

def transcribe(audio_bytes, filename, language="en", provider=None):
    pid, key = registry.resolve_stt(provider)
    try:
        if pid in ("openai-whisper", "groq-whisper"):
            base = "https://api.openai.com/v1" if pid == "openai-whisper" else "https://api.groq.com/openai/v1"
            model = "whisper-1" if pid == "openai-whisper" else "whisper-large-v3-turbo"
            with httpx.Client(timeout=180) as c:
                r = c.post(f"{base}/audio/transcriptions", headers={"Authorization": f"Bearer {key}"},
                           files={"file": (filename, audio_bytes)}, data={"model": model})
                r.raise_for_status(); return {"text": r.json()["text"], "language": language, "provider": pid}
        if pid == "deepgram":
            with httpx.Client(timeout=180) as c:
                r = c.post("https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true",
                           headers={"Authorization": f"Token {key}", "Content-Type": "audio/webm"}, content=audio_bytes)
                r.raise_for_status()
                alt = r.json()["results"]["channels"][0]["alternatives"][0]
                return {"text": alt["transcript"], "language": language, "provider": pid}
        if pid == "sarvam":
            with httpx.Client(timeout=180) as c:
                r = c.post("https://api.sarvam.ai/speech-to-text", headers={"api-subscription-key": key},
                           files={"file": (filename, audio_bytes)},
                           data={"model": "saarika:v2", "language_code": "hi-IN" if language.startswith("hi") else "unknown"})
                r.raise_for_status(); return {"text": r.json()["transcript"], "language": language, "provider": pid}
        if pid == "assemblyai":
            with httpx.Client(timeout=180) as c:
                up = c.post("https://api.assemblyai.com/v2/upload", headers={"authorization": key}, content=audio_bytes)
                up.raise_for_status()
                job = c.post("https://api.assemblyai.com/v2/transcript", headers={"authorization": key},
                             json={"audio_url": up.json()["upload_url"]}); job.raise_for_status()
                tid = job.json()["id"]
                import time
                for _ in range(60):
                    s = c.get(f"https://api.assemblyai.com/v2/transcript/{tid}", headers={"authorization": key}).json()
                    if s["status"] == "completed": return {"text": s["text"], "language": language, "provider": pid}
                    if s["status"] == "error": break
                    time.sleep(3)
        if pid == "faster-whisper":
            from faster_whisper import WhisperModel  # optional local dependency
            import io
            model = WhisperModel("small", device="cpu", compute_type="int8")
            segments, info = model.transcribe(io.BytesIO(audio_bytes))
            return {"text": " ".join(s.text for s in segments).strip(),
                    "language": info.language, "provider": pid}
    except Exception:
        pass
    return {"text": MOCK_TRANSCRIPT, "language": language, "provider": "mock"}
