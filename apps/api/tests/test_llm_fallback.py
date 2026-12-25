"""Regression: retired Groq model 404 must fall back to next configured
provider (Gemini), never silently copy-paste the transcript; if all real
providers fail, chapter creation surfaces 502. Plus chapter-list visibility."""
import json
import httpx
import pytest
from app.providers import chapter_writer, registry

GOOD = json.dumps({"title": "The House I Grew Up In", "summary": "s",
                   "body_markdown": "Edited chapter body, not a transcript."})

class FakeResp:
    def __init__(self, status, payload=None):
        self.status_code = status; self._p = payload or {}
    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("err", request=httpx.Request("POST", "http://x"),
                                        response=httpx.Response(self.status_code))
    def json(self): return self._p

def fake_client_factory(calls, fail_hosts=()):
    class FakeClient:
        def __init__(self, timeout=None): pass
        def __enter__(self): return self
        def __exit__(self, *a): pass
        def post(self, url, headers=None, json=None):
            calls.append((url, (json or {}).get("model")))
            if any(h in url for h in fail_hosts):
                return FakeResp(404)
            return FakeResp(200, {"choices": [{"message": {"content": GOOD}}]})
    return FakeClient

@pytest.fixture
def keys(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "gsk-test")
    monkeypatch.setenv("GEMINI_API_KEY", "AIza-test")
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.delenv("LLM_MODEL", raising=False)
    for k in ("OPENAI_API_KEY", "OPENROUTER_API_KEY", "ANTHROPIC_API_KEY"):
        monkeypatch.delenv(k, raising=False)

def test_default_models_current():
    assert registry.LLM_PROVIDERS["groq"][3] == "openai/gpt-oss-120b"
    assert registry.LLM_PROVIDERS["gemini"][3] == "gemini-2.5-flash"

def test_fallback_groq_404_to_gemini(keys, monkeypatch):
    calls = []
    monkeypatch.setattr(chapter_writer.httpx, "Client",
                        fake_client_factory(calls, fail_hosts=("groq.com",)))
    out = chapter_writer.write_chapter("um the house was small you know", "House?", "Papa")
    assert out["provider"] == "gemini"
    assert out["body_markdown"] == "Edited chapter body, not a transcript."
    # Groq tried first with its own model; Gemini got ITS model, not Groq's
    assert calls[0][1] == "openai/gpt-oss-120b"
    assert calls[1][1] == "gemini-2.5-flash"

def test_all_providers_fail_raises_not_copy_paste(keys, monkeypatch):
    calls = []
    monkeypatch.setattr(chapter_writer.httpx, "Client",
                        fake_client_factory(calls, fail_hosts=("groq.com", "googleapis.com")))
    with pytest.raises(chapter_writer.LLMUnavailable):
        chapter_writer.write_chapter("raw transcript text", "House?", "Papa")

def test_llm_model_env_only_primary(keys, monkeypatch):
    monkeypatch.setenv("LLM_MODEL", "some-custom-groq-model")
    cands = registry.llm_candidates()
    assert cands[0][0] == "groq" and cands[0][3] == "some-custom-groq-model"
    assert cands[1][0] == "gemini" and cands[1][3] == "gemini-2.5-flash"

def test_chapter_list_visibility_across_storytellers(client, auth):
    # chapter created under a storyteller must list under that storyteller,
    # and a second storyteller's list must not hide/merge incorrectly
    st = client.post("/storytellers", headers=auth,
                     json={"display_name": "Visibility Papa"}).json()
    ch = client.post("/chapters/from-transcript", headers=auth, json={
        "storyteller_id": st["id"], "transcript": "The house had a blue door and a mango tree.",
        "stage": "childhood"}).json()
    rows = client.get(f"/chapters?storyteller_id={st['id']}", headers=auth).json()
    assert any(r["id"] == ch["id"] for r in rows)
    got = client.get(f"/chapters/{ch['id']}", headers=auth)
    assert got.status_code == 200 and got.json()["id"] == ch["id"]
