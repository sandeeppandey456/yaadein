"""Provider registry: one config-driven catalogue for LLM, transcription (STT) and voice (TTS/cloning).

Selection order: per-request override > saved user preference > env default > mock.
Most LLM/STT providers expose OpenAI-compatible APIs, so a generic adapter covers them;
Gemini also offers an OpenAI-compatible endpoint; Anthropic/Deepgram/AssemblyAI/Sarvam/
Cartesia/PlayHT use their native APIs. Mock is always available with zero keys.
"""
import os

# id: (label, env_key, base_url, default_model, free_tier_note)
LLM_PROVIDERS = {
    "mock":       ("Mock (demo, no key)", "", "", "mock", "Always free, deterministic demo output"),
    "openai":     ("OpenAI", "OPENAI_API_KEY", "https://api.openai.com/v1", "gpt-4o-mini", "Paid; small free credits for new accounts sometimes"),
    "openrouter": ("OpenRouter", "OPENROUTER_API_KEY", "https://openrouter.ai/api/v1", "meta-llama/llama-3.3-70b-instruct:free", "Many :free models; one key for 300+ models"),
    "gemini":     ("Google Gemini", "GEMINI_API_KEY", "https://generativelanguage.googleapis.com/v1beta/openai", "gemini-2.0-flash", "Generous free tier via AI Studio"),
    "grok":       ("xAI Grok", "XAI_API_KEY", "https://api.x.ai/v1", "grok-2-latest", "Paid; occasional free credits"),
    "anthropic":  ("Anthropic Claude", "ANTHROPIC_API_KEY", "", "claude-3-5-sonnet-latest", "Paid; best prose quality for memoir editing"),
    "groq":       ("Groq", "GROQ_API_KEY", "https://api.groq.com/openai/v1", "llama-3.3-70b-versatile", "Free tier, very fast inference"),
    "together":   ("Together AI", "TOGETHER_API_KEY", "https://api.together.xyz/v1", "meta-llama/Llama-3.3-70B-Instruct-Turbo", "Free credits on signup"),
    "cerebras":   ("Cerebras", "CEREBRAS_API_KEY", "https://api.cerebras.ai/v1", "llama-3.3-70b", "Free tier, extremely fast"),
    "mistral":    ("Mistral", "MISTRAL_API_KEY", "https://api.mistral.ai/v1", "mistral-small-latest", "Free tier (La Plateforme experiment plan)"),
    "ollama":     ("Ollama (local)", "", "http://localhost:11434/v1", "llama3.1", "Free, runs on your machine; no key"),
}
STT_PROVIDERS = {
    "mock":           ("Mock (demo)", "", "Demo transcript"),
    "openai-whisper": ("OpenAI Whisper", "OPENAI_API_KEY", "Paid, ~$0.006/min, excellent Hindi/Hinglish"),
    "groq-whisper":   ("Groq Whisper", "GROQ_API_KEY", "Free tier, whisper-large-v3-turbo, very fast"),
    "deepgram":       ("Deepgram", "DEEPGRAM_API_KEY", "$200 free credit; nova-2, good Hindi"),
    "assemblyai":     ("AssemblyAI", "ASSEMBLYAI_API_KEY", "Free tier; strong diarisation"),
    "sarvam":         ("Sarvam AI (Indian languages)", "SARVAM_API_KEY", "Built for Hindi + 10 Indian languages; free credits"),
    "faster-whisper": ("faster-whisper (local)", "", "Free, self-hosted; pip install faster-whisper"),
}
TTS_PROVIDERS = {
    "mock":       ("Mock (demo)", "", False, "Silent placeholder audio"),
    "elevenlabs": ("ElevenLabs", "ELEVENLABS_API_KEY", True, "Best voice cloning; free tier ~10k chars/mo"),
    "openai-tts": ("OpenAI TTS", "OPENAI_API_KEY", False, "Natural preset voices, no cloning"),
    "cartesia":   ("Cartesia", "CARTESIA_API_KEY", True, "Fast cloning, free tier"),
    "playht":     ("PlayHT", "PLAYHT_API_KEY", True, "Cloning + many voices, free tier"),
    "sarvam":     ("Sarvam AI (Indian languages)", "SARVAM_API_KEY", False, "Hindi/Indian-language TTS (bulbul), free credits"),
    "piper":      ("Piper (local)", "", False, "Free offline TTS; Hindi voices available"),
    "xtts":       ("Coqui XTTS (local)", "", True, "Free open-source cloning, self-hosted GPU"),
}

def _key(env): return os.getenv(env, "") if env else ""

def catalogue():
    return {
        "llm": [{"id": k, "label": v[0], "default_model": v[3], "configured": bool(_key(v[1])) or k in ("mock", "ollama"),
                 "free_tier": v[4]} for k, v in LLM_PROVIDERS.items()],
        "transcription": [{"id": k, "label": v[0], "configured": bool(_key(v[1])) or k in ("mock", "faster-whisper"),
                           "free_tier": v[2]} for k, v in STT_PROVIDERS.items()],
        "tts": [{"id": k, "label": v[0], "voice_cloning": v[2],
                 "configured": bool(_key(v[1])) or k in ("mock", "piper", "xtts"),
                 "free_tier": v[3]} for k, v in TTS_PROVIDERS.items()],
    }

def resolve_llm(requested: str | None = None, model: str | None = None):
    """Returns (provider_id, api_key, base_url, model). Falls back to first configured, else mock."""
    order = [requested, os.getenv("LLM_PROVIDER"), "openai", "gemini", "groq", "openrouter", "anthropic"]
    for pid in order:
        if pid and pid in LLM_PROVIDERS:
            label, env, base, default_model, _ = LLM_PROVIDERS[pid]
            if pid in ("mock", "ollama") or _key(env):
                return pid, _key(env), base, model or os.getenv("LLM_MODEL") or default_model
    return "mock", "", "", "mock"

def resolve_stt(requested: str | None = None):
    order = [requested, os.getenv("STT_PROVIDER"), "groq-whisper", "openai-whisper", "sarvam", "deepgram", "assemblyai"]
    for pid in order:
        if pid and pid in STT_PROVIDERS:
            env = STT_PROVIDERS[pid][1]
            if pid in ("mock", "faster-whisper") or _key(env):
                return pid, _key(env)
    return "mock", ""

def resolve_tts(requested: str | None = None):
    order = [requested, os.getenv("TTS_PROVIDER"), "elevenlabs", "sarvam", "openai-tts", "cartesia", "playht"]
    for pid in order:
        if pid and pid in TTS_PROVIDERS:
            env = TTS_PROVIDERS[pid][1]
            if pid in ("mock", "piper", "xtts") or _key(env):
                return pid, _key(env)
    return "mock", ""
