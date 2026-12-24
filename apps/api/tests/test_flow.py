def test_health_mock_providers(client):
    r = client.get("/health"); assert r.status_code == 200
    assert r.json()["providers"]["transcription"] == "mock"

def test_auth_login_and_me(client, auth):
    r = client.post("/auth/login", json={"email": "sandeep@example.com", "password": "password123"})
    assert r.status_code == 200
    assert client.get("/auth/me", headers=auth).json()["email"] == "sandeep@example.com"
    assert client.get("/auth/me").status_code == 401

def test_prompt_bank_seeded(client):
    prompts = client.get("/prompts").json()
    assert len(prompts) >= 40
    assert {p["stage"] for p in prompts} >= {"childhood", "family", "wisdom"}
    assert all(p["follow_ups"] for p in prompts)

def test_full_story_flow(client, auth):
    st = client.post("/storytellers", json={"display_name": "Papa", "relation": "father", "language": "hinglish"}, headers=auth).json()
    nxt = client.get(f"/prompts/next?storyteller_id={st['id']}", headers=auth).json()
    assert nxt["stage"] == "childhood"
    sess = client.post("/prompt-sessions", json={"storyteller_id": st["id"], "prompt_id": nxt["id"]}, headers=auth).json()
    rec = client.post("/recordings", data={"storyteller_id": st["id"], "prompt_session_id": sess["id"]},
                      files={"file": ("story.webm", b"fake-audio", "audio/webm")}, headers=auth).json()
    tr = client.post(f"/recordings/{rec['id']}/transcribe", headers=auth).json()
    assert tr["provider"] == "mock" and "railway" in tr["text"]
    ch = client.post(f"/chapters/from-recording/{rec['id']}", headers=auth).json()
    assert ch["title"] and "chulha" in ch["body_markdown"] and "uh" not in ch["body_markdown"].lower().split()
    chapters = client.get(f"/chapters?storyteller_id={st['id']}", headers=auth).json()
    assert len(chapters) == 1
    # next prompt advances
    nxt2 = client.get(f"/prompts/next?storyteller_id={st['id']}", headers=auth).json()
    assert nxt2["id"] != nxt["id"]

def test_voice_consent_safeguard_and_listen(client, auth):
    st = client.post("/storytellers", json={"display_name": "Mummy", "relation": "mother"}, headers=auth).json()
    ch = client.post("/chapters/from-transcript", headers=auth, json={
        "storyteller_id": st["id"], "transcript": "I was born in a small village. We walked to school barefoot."}).json()
    # no consent -> enrol refused, listen refused
    assert client.post("/voice/enrol", headers=auth, json={"storyteller_id": st["id"], "consent_given": False}).status_code == 403
    assert client.post(f"/chapters/{ch['id']}/listen", headers=auth).status_code == 403
    ok = client.post("/voice/enrol", headers=auth, json={"storyteller_id": st["id"], "consent_given": True})
    assert ok.status_code == 200
    audio = client.post(f"/chapters/{ch['id']}/listen", headers=auth)
    assert audio.status_code == 200 and audio.content[:4] == b"RIFF"

def test_book_export(client, auth):
    st = client.post("/storytellers", json={"display_name": "Dadi", "relation": "grandparent"}, headers=auth).json()
    client.post("/chapters/from-transcript", headers=auth, json={
        "storyteller_id": st["id"], "transcript": "Our village had one well. Everyone gathered there at dawn."})
    book = client.post("/books", headers=auth, json={"storyteller_id": st["id"], "title": "Dadi Ki Kahaniyan"}).json()
    md = client.get(f"/books/{book['id']}/export", headers=auth)
    assert "Dadi Ki Kahaniyan" in md.text and "well" in md.text
    share = client.post(f"/books/{book['id']}/shares", headers=auth, json={"email": "family@example.com"})
    assert share.status_code == 200 and share.json()["invite_token"]

def test_provider_registry_and_prefs(client, auth):
    cat = client.get("/providers").json()
    llm_ids = {p["id"] for p in cat["llm"]}
    assert {"openai", "openrouter", "gemini", "grok", "anthropic", "groq", "ollama", "mock"} <= llm_ids
    assert {"sarvam", "deepgram", "groq-whisper"} <= {p["id"] for p in cat["transcription"]}
    assert {"elevenlabs", "sarvam", "cartesia", "xtts"} <= {p["id"] for p in cat["tts"]}
    r = client.put("/settings/providers", headers=auth, json={
        "llm_provider": "groq", "llm_model": "llama-3.3-70b-versatile",
        "transcription_provider": "sarvam", "tts_provider": "elevenlabs"})
    assert r.status_code == 200
    assert client.get("/settings/providers", headers=auth).json()["llm_provider"] == "groq"
    # no keys configured -> pipeline still falls back to mock and works
    fu = client.post("/prompts/followups", headers=auth,
                     json={"transcript": "We lived near the railway line.", "prompt_question": "Your childhood home?"})
    assert fu.status_code == 200 and len(fu.json()["follow_ups"]) == 3
