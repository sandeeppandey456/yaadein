"""Chapter writer + follow-up generation via the provider registry.
Generic OpenAI-compatible adapter covers OpenAI/OpenRouter/Gemini/Grok/Groq/Together/
Cerebras/Mistral/Ollama; Anthropic uses its native API; mock is deterministic."""
import json, logging, re, httpx
log = logging.getLogger(__name__)

class LLMUnavailable(RuntimeError):
    """All configured real LLM providers failed. Callers must surface this
    (502) instead of silently saving a copy-pasted transcript as a chapter."""
from . import registry

SYSTEM = ("You are a memoir editor. Rewrite the spoken transcript into a publish-worthy book chapter. "
          "Preserve the storyteller's voice, facts, names and emotional truth. Remove fillers and repetition, "
          "add paragraph breaks. Do not invent events. "
          'Return JSON only: {"title": ..., "summary": one line, "body_markdown": ...}')

def _mock(transcript, prompt_question):
    text = re.sub(r"\b(uh|um|you know)\b", "", transcript, flags=re.I)
    text = re.sub(r"\s+", " ", text).strip().lstrip(", ").capitalize()
    sentences = re.split(r"(?<=[.!?])\s+", text)
    paras, cur = [], []
    for s in sentences:
        cur.append(s.strip())
        if len(cur) == 3: paras.append(" ".join(cur)); cur = []
    if cur: paras.append(" ".join(cur))
    title = "The House by the Railway Line" if "railway" in text.lower() else "A Memory Worth Keeping"
    return {"title": title, "summary": paras[0][:140] if paras else "",
            "body_markdown": "\n\n".join(paras), "provider": "mock", "model": "mock"}

def _llm_chat(system, user, provider=None, model=None):
    """Try each configured provider in order; log provider+model+error and
    fall through on 404/5xx/timeout/bad JSON. Returns (text, pid, model),
    (None, "mock", "mock") only when no real provider is configured.
    Raises LLMUnavailable if real providers are configured but all fail."""
    candidates = registry.llm_candidates(provider, model)
    errors = []
    for pid, key, base, mdl in candidates:
        if pid == "mock":
            return None, pid, mdl
        try:
            with httpx.Client(timeout=120) as c:
                if pid == "anthropic":
                    r = c.post("https://api.anthropic.com/v1/messages",
                               headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
                               json={"model": mdl, "max_tokens": 2000, "system": system,
                                     "messages": [{"role": "user", "content": user}]})
                    r.raise_for_status(); return r.json()["content"][0]["text"], pid, mdl
                headers = {"Authorization": f"Bearer {key}"} if key else {}
                r = c.post(f"{base}/chat/completions", headers=headers,
                           json={"model": mdl, "messages": [{"role": "system", "content": system},
                                                             {"role": "user", "content": user}]})
                r.raise_for_status()
                return r.json()["choices"][0]["message"]["content"], pid, mdl
        except Exception as e:
            errors.append(f"{pid}/{mdl}: {e}")
            log.warning("LLM provider failed provider=%s model=%s error=%s", pid, mdl, e)
    raise LLMUnavailable("All configured LLM providers failed: " + "; ".join(errors))

def _parse(text):
    return json.loads(re.search(r"\{.*\}", text, re.S).group(0))

def write_chapter(transcript, prompt_question, storyteller_name="", provider=None, model=None):
    user = f"Storyteller: {storyteller_name}\nGuided question: {prompt_question}\n\nTranscript:\n{transcript}"
    text, pid, mdl = _llm_chat(SYSTEM, user, provider, model)  # may raise LLMUnavailable
    if text:
        return {**_parse(text), "provider": pid, "model": mdl}
    return _mock(transcript, prompt_question)

def generate_followups(transcript, prompt_question, provider=None, model=None):
    """Adaptive follow-up probes based on what the storyteller just said."""
    try:
        text, pid, mdl = _llm_chat(
            "Given a memoir answer, return JSON {\"follow_ups\": [3 short, warm, specific follow-up questions]}",
            f"Question: {prompt_question}\nAnswer: {transcript}", provider, model)
        if text:
            return {"follow_ups": _parse(text)["follow_ups"], "provider": pid, "model": mdl}
    except Exception as e:
        log.warning("follow-up generation failed, using generic probes: %s", e)
    return {"follow_ups": ["What happened next?", "Who else was there, and what did they say?",
                           "Why does this memory still stay with you?"], "provider": "mock", "model": "mock"}

UPDATE_SYSTEM = ("You are a memoir editor updating an existing book chapter. Preserve the storyteller's voice, "
          "facts, names and emotional truth; keep what still fits, weave in the revised/new material, "
          "follow the editor instruction, do not invent events. "
          'Return JSON only: {"title": ..., "summary": one line, "body_markdown": ...}')

def _mock_update(current, source_text, instruction):
    instr = (instruction or "").lower()
    if source_text and source_text.strip():
        written = _mock(source_text, "")
        title = current.get("title") or written["title"]
        # Keep existing title unless the material clearly changed the story's centre.
        return {**written, "title": title}
    body = current.get("body_markdown", "")
    paras = [p for p in body.split("\n\n") if p.strip()]
    if any(w in instr for w in ("short", "brief", "trim", "condense")) and len(paras) > 1:
        paras = paras[:max(1, len(paras) // 2)]
    elif any(w in instr for w in ("long", "expand", "detail")):
        paras = paras + ["And that is how it stayed in the memory — clear as the day it happened."]
    new_body = "\n\n".join(paras)
    return {"title": current.get("title", "A Memory Worth Keeping"),
            "summary": (paras[0][:140] if paras else current.get("summary", "")),
            "body_markdown": new_body, "provider": "mock", "model": "mock"}

def update_chapter(current, source_text, instruction="", prompt_question="",
                   storyteller_name="", provider=None, model=None):
    """Regenerate a chapter from revised/appended source material + instruction."""
    user = (f"Storyteller: {storyteller_name}\nGuided question: {prompt_question}\n"
            f"Editor instruction: {instruction or 'Update the chapter to match the revised answer.'}\n\n"
            f"Current chapter title: {current.get('title','')}\nCurrent chapter:\n{current.get('body_markdown','')}\n\n"
            f"Revised / additional answer:\n{source_text or '(no new answer — apply the instruction to the current chapter)'}")
    text, pid, mdl = _llm_chat(UPDATE_SYSTEM, user, provider, model)  # may raise LLMUnavailable
    if text:
        return {**_parse(text), "provider": pid, "model": mdl}
    return _mock_update(current, source_text, instruction)
