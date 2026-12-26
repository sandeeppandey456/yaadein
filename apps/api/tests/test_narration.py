import io, uuid, zipfile
import pytest

from app.providers import voice as voice_mod
from app.providers.voice import VoiceProviderError


def _register(client):
    r = client.post("/auth/register", json={
        "email": f"narration-{uuid.uuid4().hex[:8]}@example.com",
        "password": "password123", "name": "Narration Test"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def _chapter_with_recording(client, auth, audio=b"recording-voice-bytes-1"):
    st = client.post("/storytellers", json={
        "display_name": "Narrator", "relation": "father", "language": "en"},
        headers=auth).json()
    rec = client.post("/recordings", data={"storyteller_id": st["id"]},
                      files={"file": ("story.webm", audio, "audio/webm")},
                      headers=auth).json()
    tr = client.post(f"/recordings/{rec['id']}/transcribe", headers=auth)
    assert tr.status_code == 200, tr.text
    ch = client.post(f"/chapters/from-recording/{rec['id']}", headers=auth).json()
    book = client.post("/books", headers=auth, json={
        "storyteller_id": st["id"], "title": "Voice Test Book"}).json()
    return st, rec, ch, book


def _patch_cloning(monkeypatch):
    monkeypatch.setenv("TTS_PROVIDER", "sarvam")
    monkeypatch.setenv("SARVAM_API_KEY", "test-sarvam-key")
    monkeypatch.setenv("ELEVENLABS_API_KEY", "test-eleven-key")
    calls = {}

    def fake_enrol(name, samples, provider=None, filenames=None, language="en-IN"):
        calls["enrol"] = {"name": name, "samples": list(samples or []),
                          "provider": provider, "filenames": list(filenames or []),
                          "language": language}
        return {"provider": "elevenlabs", "provider_voice_id": "real-voice-123"}

    def fake_synth(text, provider_voice_id, provider=None, language="hi-IN"):
        calls["synth"] = {"text": text, "voice": provider_voice_id,
                          "provider": provider, "language": language}
        if provider == "elevenlabs":
            return b"ID3" + b"real-cloned-narration" * 80, "audio/mpeg"
        return b"RIFF" + b"\x00" * 200, "audio/wav"

    monkeypatch.setattr(voice_mod, "enrol_voice", fake_enrol)
    monkeypatch.setattr(voice_mod, "synthesise", fake_synth)
    return calls


def test_clone_provider_prefers_configured_cloners(monkeypatch):
    monkeypatch.setenv("TTS_PROVIDER", "sarvam")
    monkeypatch.setenv("SARVAM_API_KEY", "sarvam-key")
    monkeypatch.setenv("ELEVENLABS_API_KEY", "eleven-key")
    assert voice_mod.resolve_clone_provider() == "elevenlabs"
    assert voice_mod.clone_provider_candidates() == ["elevenlabs", "sarvam"]
    # Sarvam can clone too when it is the only configured provider.
    monkeypatch.delenv("ELEVENLABS_API_KEY", raising=False)
    assert voice_mod.resolve_clone_provider() == "sarvam"
    # Non-cloning TTS defaults are ignored for voice enrolment.
    monkeypatch.delenv("SARVAM_API_KEY", raising=False)
    monkeypatch.setenv("TTS_PROVIDER", "openai-tts")
    monkeypatch.setenv("OPENAI_API_KEY", "openai-key")
    assert voice_mod.resolve_clone_provider() == "mock"


def test_clone_falls_back_to_next_configured_provider(client, monkeypatch):
    monkeypatch.setenv("TTS_PROVIDER", "sarvam")
    monkeypatch.setenv("SARVAM_API_KEY", "test-sarvam-key")
    monkeypatch.setenv("ELEVENLABS_API_KEY", "test-eleven-key")
    attempted = []

    def enrol(name, samples, provider=None, filenames=None, language="en-IN"):
        attempted.append(provider)
        if provider == "elevenlabs":
            raise VoiceProviderError("ElevenLabs plan does not include cloning")
        assert provider == "sarvam"
        return {"provider": "sarvam", "provider_voice_id": "svc-cloned-voice"}

    def synth(text, provider_voice_id, provider=None, language="hi-IN"):
        assert provider == "sarvam" and provider_voice_id == "svc-cloned-voice"
        assert language == "en-IN"
        return b"ID3" + b"sarvam-cloned-audio" * 80, "audio/mpeg"

    monkeypatch.setattr(voice_mod, "enrol_voice", enrol)
    monkeypatch.setattr(voice_mod, "synthesise", synth)
    auth = _register(client)
    st, rec, ch, _book = _chapter_with_recording(client, auth)
    r = client.post("/voice/enrol", headers=auth, json={
        "storyteller_id": st["id"], "consent_given": True})
    assert r.status_code == 200, r.text
    assert r.json()["provider"] == "sarvam"
    assert attempted == ["elevenlabs", "sarvam"]
    listen = client.post(f"/chapters/{ch['id']}/listen", headers=auth)
    assert listen.status_code == 200 and listen.content.startswith(b"ID3")


def test_listen_requires_explicit_consent_even_with_recording(client, monkeypatch):
    _patch_cloning(monkeypatch)
    auth = _register(client)
    st, _rec, ch, _book = _chapter_with_recording(client, auth)
    assert client.post(f"/chapters/{ch['id']}/listen", headers=auth).status_code == 403
    no = client.post("/voice/enrol", headers=auth, json={
        "storyteller_id": st["id"], "consent_given": False})
    assert no.status_code == 403


def test_long_text_chunks_preserve_full_chapter():
    text = ("The railway line ran behind our house. " * 160).strip()
    chunks = voice_mod._chunks(text, 200)
    assert len(chunks) > 1
    assert all(len(c) <= 200 for c in chunks)
    assert " ".join(chunks) == text


def test_auto_clone_from_recording_narrates_qr_and_audiobook(client, monkeypatch):
    calls = _patch_cloning(monkeypatch)
    auth = _register(client)
    st, rec, ch, book = _chapter_with_recording(client, auth)

    share = client.post(f"/chapters/{ch['id']}/audio-share", headers=auth,
                        json={"enabled": True})
    assert share.status_code == 200
    token = share.json()["url"].rsplit("/", 1)[-1]

    info = client.get(f"/public/chapters/{token}").json()
    assert info["has_original_audio"] and info["has_audio"]

    audio = client.get(f"/public/chapters/{token}/audio")
    assert audio.status_code == 200, audio.text
    assert audio.headers["content-type"].startswith("audio/mpeg")
    assert audio.content.startswith(b"ID3")
    assert len(audio.content) > 1000

    # the cloned voice was built from the storyteller's own recording
    enrol = calls["enrol"]
    assert enrol["provider"] == "elevenlabs"
    assert enrol["samples"] == [b"recording-voice-bytes-1"]
    assert enrol["filenames"][0].endswith(".webm")
    assert calls["synth"]["provider"] == "elevenlabs"
    assert calls["synth"]["voice"] == "real-voice-123"
    assert "railway" in calls["synth"]["text"].lower() or len(calls["synth"]["text"]) > 20

    profile = client.get(f"/voice/profile?storyteller_id={st['id']}", headers=auth).json()
    assert profile["enrolled"] and profile["provider"] == "elevenlabs"
    assert profile["sample_recording_ids"] == [rec["id"]]
    assert profile["recordings_available"] >= 1
    assert client.get(f"/chapters/{ch['id']}", headers=auth).json()["has_audio"] is True

    # QR audio is cached; audiobook ZIP carries the same full narration MP3
    z = client.get(f"/books/{book['id']}/audiobook?format=zip", headers=auth)
    assert z.status_code == 200, z.text
    with zipfile.ZipFile(io.BytesIO(z.content)) as zf:
        names = zf.namelist()
        mp3 = next(n for n in names if n.endswith(".mp3"))
        assert zf.read(mp3) == audio.content
    mp3_resp = client.get(f"/books/{book['id']}/audiobook?format=mp3", headers=auth)
    assert mp3_resp.status_code in (200, 501)
    if mp3_resp.status_code == 200:
        assert len(mp3_resp.content) > 1000


def test_voice_enrol_uses_latest_recording_when_ids_empty(client, monkeypatch):
    calls = _patch_cloning(monkeypatch)
    auth = _register(client)
    st, rec, _ch, _book = _chapter_with_recording(client, auth, b"sample-voice-bytes")
    r = client.post("/voice/enrol", headers=auth, json={
        "storyteller_id": st["id"], "consent_given": True,
        "consent_text_version": "v1", "sample_recording_ids": []})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["provider"] == "elevenlabs" and body["enrolled"] is True
    assert body["sample_recording_ids"] == [rec["id"]]
    assert calls["enrol"]["samples"] == [b"sample-voice-bytes"]


def test_voice_enrol_failure_is_not_hidden_as_mock(client, monkeypatch):
    _patch_cloning(monkeypatch)

    def failing_enrol(*args, **kwargs):
        raise VoiceProviderError("ElevenLabs unavailable")

    monkeypatch.setattr(voice_mod, "enrol_voice", failing_enrol)
    auth = _register(client)
    st, _rec, ch, _book = _chapter_with_recording(client, auth)
    r = client.post("/voice/enrol", headers=auth, json={
        "storyteller_id": st["id"], "consent_given": True})
    assert r.status_code == 502 and "ElevenLabs unavailable" in r.text
    profile = client.get(f"/voice/profile?storyteller_id={st['id']}", headers=auth).json()
    assert profile["enrolled"] is False
    listen = client.post(f"/chapters/{ch['id']}/listen", headers=auth)
    assert listen.status_code == 403  # explicit consent/enrolment required
    # QR falls back to the original recording instead of a blank/silent response
    share = client.post(f"/chapters/{ch['id']}/audio-share", headers=auth,
                        json={"enabled": True}).json()
    token = share["url"].rsplit("/", 1)[-1]
    fallback = client.get(f"/public/chapters/{token}/audio")
    assert fallback.status_code == 200
    assert fallback.content == b"recording-voice-bytes-1"
    assert fallback.headers["content-type"].startswith("audio/webm")


def test_listen_requires_consent_without_recordings(client):
    auth = _register(client)
    st = client.post("/storytellers", json={"display_name": "No Rec"}, headers=auth).json()
    ch = client.post("/chapters/from-transcript", headers=auth, json={
        "storyteller_id": st["id"], "transcript": "A written memory only."}).json()
    assert client.post(f"/chapters/{ch['id']}/listen", headers=auth).status_code == 403
