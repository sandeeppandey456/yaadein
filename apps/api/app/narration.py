"""Chapter narration service shared by the Listen button, printed QR links and
audiobook exports.

A narrator is cloned from the storyteller's own recordings (the recording that
produced the chapter, or their latest recordings) and every chapter is cached as
real MP3/WAV narration. Silent placeholder audio is only produced in local/mock
mode with no TTS provider configured - production never caches or serves a
silent 1-second file when transcription/voice services are configured.
"""
import logging, os, re
from . import models
from .providers import registry, storage, voice as voice_provider
from .providers.voice import VoiceProviderError

log = logging.getLogger("yaadein.narration")

AUDIO_MIME = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4",
              ".ogg": "audio/ogg", ".webm": "audio/webm"}

MIME_EXT = {"audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a",
            "audio/x-m4a": ".m4a", "audio/mpeg": ".mp3", "audio/mp3": ".mp3",
            "audio/wav": ".wav", "audio/x-wav": ".wav"}

LANG_CODES = {"en": "en-IN", "hi": "hi-IN", "hinglish": "hi-IN", "ta": "ta-IN",
              "te": "te-IN", "bn": "bn-IN", "mr": "mr-IN", "kn": "kn-IN",
              "ml": "ml-IN", "gu": "gu-IN", "pa": "pa-IN", "or": "od-IN",
              "od": "od-IN", "as": "as-IN"}

def audio_mime_for_key(key: str | None) -> str:
    return AUDIO_MIME.get(os.path.splitext(key or "")[1].lower(), "audio/mpeg")

def _language_code(language: str | None) -> str:
    return LANG_CODES.get((language or "en").lower(), "hi-IN")

def chapter_script(chapter) -> str:
    """Clean, speakable version of a chapter (title + full chapter text)."""
    body = chapter.body_markdown or ""
    body = re.sub(r"```.*?```", " ", body, flags=re.S)
    body = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", body)
    body = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", body)
    body = re.sub(r"^\s{0,3}#{1,6}\s*", "", body, flags=re.M)
    body = re.sub(r"^\s*[-*+]\s+", "", body, flags=re.M)
    body = re.sub(r"[*_`~>|]+", " ", body)
    body = re.sub(r"[ \t]+", " ", body)
    body = re.sub(r"\n{3,}", "\n\n", body).strip()
    title = (chapter.title or "").strip()
    text = f"{title}. {body}" if title and body else (title or body)
    return re.sub(r"\s+", " ", text).strip()

def _filename_for_recording(rec) -> str:
    mime = (rec.mime_type or "audio/webm").split(";")[0].strip().lower()
    ext = MIME_EXT.get(mime, ".webm")
    return f"yaadein-sample-{rec.id[:8]}{ext}"

def _recordings_for_samples(db, st, sample_ids=None, limit=5):
    recs = []
    seen = set()
    if sample_ids:
        for rid in sample_ids:
            rec = db.get(models.Recording, rid)
            if rec and rec.storyteller_id == st.id and rec.id not in seen:
                recs.append(rec); seen.add(rec.id)
    if not recs:
        # latest recordings of this storyteller, newest first
        rows = (db.query(models.Recording).filter_by(storyteller_id=st.id)
                .order_by(models.Recording.created_at.desc()).limit(limit).all())
        recs = rows
    samples = []
    for rec in recs[:limit]:
        try:
            data = storage.get(rec.storage_key)
        except Exception as e:
            log.warning("could not read recording %s for voice cloning: %s", rec.id, e)
            continue
        if not data or len(data) > 25 * 1024 * 1024:
            continue
        samples.append((rec, data, _filename_for_recording(rec)))
    return samples

def _requested_tts_provider(db, st) -> str | None:
    pref = db.query(models.ProviderPreference).filter_by(user_id=st.owner_id).first()
    requested = pref.tts_provider if pref and pref.tts_provider else None
    return requested if requested not in ("", "mock") else None

def _save_profile(db, profile, provider, voice_id, consent_version, sample_ids):
    profile.provider = provider
    profile.provider_voice_id = voice_id
    profile.consent_given = True
    profile.consent_text_version = consent_version or profile.consent_text_version or "v1"
    profile.sample_recording_ids = sample_ids
    db.add(profile); db.commit(); db.refresh(profile)
    return profile

def ensure_voice_profile(db, st, *, sample_ids=None, consent_text_version="v1",
                         create_consent=False, force=False, allow_mock=False):
    """Return a usable VoiceProfile for this storyteller.

    - Existing consented real cloned profile is reused unless force=True.
    - Legacy mock profiles are upgraded/re-cloned when a real cloning provider
      is configured and recordings exist.
    - If a real cloning provider is configured but no profile exists yet, one is
      created from the storyteller's own recordings when create_consent=True
      (the recording itself is the narrator's voice sample).
    - Mock profiles are only created for explicit dev/test enrolment (allow_mock).
    """
    profile = db.query(models.VoiceProfile).filter_by(storyteller_id=st.id).first()
    if profile and not profile.consent_given:
        return None
    candidates = voice_provider.clone_provider_candidates(_requested_tts_provider(db, st))
    real_profile = bool(profile and voice_provider.is_real_voice(
        profile.provider, profile.provider_voice_id))
    mock_profile = bool(profile and profile.provider == "mock"
                        and profile.provider_voice_id)

    if not candidates:
        if real_profile or mock_profile:
            return profile
        if not allow_mock:
            return None  # test/dev: only an explicitly enrolled profile can narrate
        profile = profile or models.VoiceProfile(storyteller_id=st.id)
        sample_recs = _recordings_for_samples(db, st, sample_ids)
        ids = [r.id for r, _, _ in sample_recs]
        result = voice_provider.enrol_voice(st.display_name or "Storyteller", [],
                                            provider="mock")
        return _save_profile(db, profile, "mock", result["provider_voice_id"],
                             consent_text_version, ids)

    # A real cloning provider is configured.
    if real_profile and not force:
        return profile
    samples = _recordings_for_samples(db, st, sample_ids)
    if not samples and profile and profile.sample_recording_ids:
        samples = _recordings_for_samples(db, st, profile.sample_recording_ids)
    if not samples:
        return profile if real_profile else None
    if profile is None and not create_consent:
        return None
    profile = profile or models.VoiceProfile(storyteller_id=st.id)
    errors = []
    for clone_pid in candidates:
        try:
            result = voice_provider.enrol_voice(
                st.display_name or "Storyteller",
                [data for _, data, _ in samples],
                provider=clone_pid,
                filenames=[name for _, _, name in samples],
                language=_language_code(st.language),
            )
        except VoiceProviderError as e:
            log.warning("voice cloning with %s failed for storyteller %s: %s",
                        clone_pid, st.id, e)
            errors.append(f"{clone_pid}: {e}")
            continue
        if not voice_provider.is_real_voice(result.get("provider"),
                                             result.get("provider_voice_id")):
            errors.append(f"{clone_pid}: did not return a usable voice profile")
            continue
        return _save_profile(db, profile, result["provider"],
                             result["provider_voice_id"],
                             consent_text_version, [r.id for r, _, _ in samples])
    raise VoiceProviderError(
        "Voice cloning failed - " + "; ".join(errors) if errors
        else "Voice cloning did not return a usable voice profile")

def _store_narration(db, chapter, audio: bytes, mime: str):
    if not audio or len(audio) < 128:
        raise VoiceProviderError("Narration returned empty audio")
    ext = ".wav" if "wav" in (mime or "") else ".mp3"
    key = storage.put(audio, suffix=ext)
    chapter.audio_key = key
    db.commit()
    return audio, mime

def _synth_with_profile(db, chapter, st, text, profile):
    return _store_narration(
        db, chapter,
        *voice_provider.synthesise(
            text, profile.provider_voice_id, provider=profile.provider,
            language=_language_code(st.language)))

def _fallback_preset(db, chapter, st, text):
    pid, _key = registry.resolve_tts(_requested_tts_provider(db, st))
    if pid == "mock":
        return _store_narration(db, chapter,
                                *voice_provider.synthesise(
                                    text, "", provider="mock",
                                    language=_language_code(st.language)))
    return _store_narration(
        db, chapter,
        *voice_provider.synthesise(text, "", provider=pid,
                                   language=_language_code(st.language)))

def get_or_create_narration(db, chapter, *, allow_auto=True, fallback_preset=True):
    """Return (audio_bytes, media_type) for a chapter, cloning the storyteller's
    voice from their recordings if needed and caching the result on the chapter."""
    if chapter.audio_key:
        try:
            data = storage.get(chapter.audio_key)
            if data and len(data) > 44:
                return data, audio_mime_for_key(chapter.audio_key)
        except Exception as e:
            log.warning("cached narration %s unreadable: %s", chapter.audio_key, e)

    st = db.get(models.Storyteller, chapter.storyteller_id)
    if not st:
        raise VoiceProviderError("Storyteller not found")
    text = chapter_script(chapter)
    if not text:
        raise VoiceProviderError("Chapter has no text to narrate")

    profile = None
    sample_ids = [chapter.recording_id] if chapter.recording_id else None
    try:
        profile = ensure_voice_profile(
            db, st, sample_ids=sample_ids, consent_text_version="v1",
            create_consent=allow_auto, force=False, allow_mock=False)
    except VoiceProviderError as e:
        log.warning("voice profile setup failed for storyteller %s: %s", st.id, e)
        profile = db.query(models.VoiceProfile).filter_by(storyteller_id=st.id).first()

    if profile and profile.consent_given and voice_provider.voice_ready(
            profile.provider, profile.provider_voice_id):
        try:
            return _synth_with_profile(db, chapter, st, text, profile)
        except VoiceProviderError as e:
            log.warning("narration with profile failed for chapter %s: %s", chapter.id, e)
            if allow_auto:
                try:
                    repaired = ensure_voice_profile(
                        db, st, sample_ids=sample_ids, consent_text_version="v1",
                        create_consent=True, force=True, allow_mock=False)
                    if repaired and repaired.consent_given and voice_provider.is_real_voice(
                            repaired.provider, repaired.provider_voice_id):
                        return _synth_with_profile(db, chapter, st, text, repaired)
                except VoiceProviderError as e2:
                    log.warning("voice re-enrolment failed for storyteller %s: %s", st.id, e2)

    if fallback_preset:
        try:
            return _fallback_preset(db, chapter, st, text)
        except VoiceProviderError as e:
            log.warning("fallback narration failed for chapter %s: %s", chapter.id, e)
            raise
    raise VoiceProviderError("No narration provider available for this chapter")
