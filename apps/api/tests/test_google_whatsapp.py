"""Google login (mocked verifier) + WhatsApp Q&A channel (mock provider)."""
import hashlib
import hmac
import json

from app import google_auth, whatsapp as wa
from app.config import settings

PHONE = "919876543210"


def _storyteller(client, auth, name="Papa WA"):
    return client.post("/storytellers", headers=auth,
                       json={"display_name": name, "relation": "father",
                             "language": "hi"}).json()


def _meta_text(phone, body):
    return {"entry": [{"changes": [{"value": {"messages": [
        {"from": phone, "type": "text", "text": {"body": body}}]}}]}]}


def _meta_audio(phone, media_id="media-123"):
    return {"entry": [{"changes": [{"value": {"messages": [
        {"from": phone, "type": "audio",
         "audio": {"id": media_id, "mime_type": "audio/ogg"}}]}}]}]}


# ------------------------------------------------------------------- Google
def test_google_login_create_link_and_reject(client, monkeypatch):
    claims = {"sub": "google-sub-1", "email": "guser@example.com",
              "email_verified": True, "name": "G User"}
    monkeypatch.setattr(google_auth, "verify_google_id_token", lambda cred: claims)
    r = client.post("/auth/google", json={"credential": "fake-id-token"})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["email"] == "guser@example.com"
    assert r.json()["user"]["google_linked"] and not r.json()["user"]["has_password"]
    headers = {"Authorization": f"Bearer {r.json()['token']}"}
    assert client.get("/auth/me", headers=headers).json()["name"] == "G User"
    # second login: same user, not a duplicate
    r2 = client.post("/auth/google", json={"credential": "fake-id-token"})
    assert r2.json()["user"]["id"] == r.json()["user"]["id"]
    # does NOT silently link to an existing password account with the same email
    reg = client.post("/auth/register", json={"email": "linkme@example.com",
                                              "password": "password123", "name": "Link"})
    assert reg.status_code == 200
    pw_headers = {"Authorization": f"Bearer {reg.json()['token']}"}
    claims.update({"sub": "google-sub-2", "email": "linkme@example.com"})
    blocked = client.post("/auth/google", json={"credential": "fake-id-token"})
    assert blocked.status_code == 409
    assert blocked.json()["detail"]["code"] == "link_required"
    # explicit linking from the signed-in account works
    link = client.post("/auth/google/link", headers=pw_headers, json={"credential": "fake-id-token"})
    assert link.status_code == 200 and link.json()["google_linked"]
    # and now Google sign-in goes straight to that account
    r3 = client.post("/auth/google", json={"credential": "fake-id-token"})
    assert r3.status_code == 200 and r3.json()["user"]["id"] == reg.json()["user"]["id"]
    # unverified email and bad token are rejected
    claims.update({"sub": "google-sub-3", "email": "x@example.com",
                   "email_verified": False})
    assert client.post("/auth/google", json={"credential": "t"}).status_code == 401

    def boom(cred):
        raise ValueError("bad token")
    monkeypatch.setattr(google_auth, "verify_google_id_token", boom)
    assert client.post("/auth/google", json={"credential": "t"}).status_code == 401


def test_email_normalization_across_password_and_google(client, monkeypatch):
    r = client.post("/auth/register", json={"email": "Mixed.Case@Example.COM",
                                            "password": "password123", "name": "Case"})
    assert r.status_code == 200 and r.json()["user"]["email"] == "mixed.case@example.com"
    # duplicate check is case-insensitive
    assert client.post("/auth/register", json={"email": "mixed.case@example.com",
                                               "password": "password123", "name": "Dup"}).status_code == 409
    assert client.post("/auth/login", json={"email": "MIXED.CASE@example.com",
                                            "password": "password123"}).status_code == 200
    # Google sign-in with same email must not create a second account
    claims = {"sub": "google-case-sub", "email": "mixed.case@example.com",
              "email_verified": True, "name": "Case"}
    monkeypatch.setattr(google_auth, "verify_google_id_token", lambda cred: claims)
    blocked = client.post("/auth/google", json={"credential": "t"})
    assert blocked.status_code == 409 and blocked.json()["detail"]["code"] == "link_required"


def test_google_only_account_password_reset_and_logout(client, monkeypatch):
    claims = {"sub": "google-pw-sub", "email": "gonly@example.com",
              "email_verified": True, "name": "G Only"}
    monkeypatch.setattr(google_auth, "verify_google_id_token", lambda cred: claims)
    r = client.post("/auth/google", json={"credential": "t"})
    assert r.status_code == 200
    headers = {"Authorization": f"Bearer {r.json()['token']}"}
    # password login cannot work before a password is set
    assert client.post("/auth/login", json={"email": "gonly@example.com",
                                            "password": "password123"}).status_code == 401
    # authenticated Google user can set a password without an old one
    sp = client.post("/auth/set-password", headers=headers, json={"password": "newpassword123"})
    assert sp.status_code == 200, sp.text
    assert sp.json()["user"]["has_password"]
    new_headers = {"Authorization": f"Bearer {sp.json()['token']}"}
    # old token was revoked by token_version bump
    assert client.get("/auth/me", headers=headers).status_code == 401
    assert client.get("/auth/me", headers=new_headers).status_code == 200
    assert client.post("/auth/login", json={"email": "gonly@example.com",
                                            "password": "newpassword123"}).status_code == 200
    # forgot-password in mock mode returns a dev reset url; reset works once
    fp = client.post("/auth/forgot-password", json={"email": "GONLY@example.com"})
    assert fp.status_code == 200 and fp.json()["dev_reset_url"]
    token = fp.json()["dev_reset_url"].split("token=")[-1]
    rp = client.post("/auth/reset-password", json={"token": token, "password": "resetpassword123"})
    assert rp.status_code == 200
    again = client.post("/auth/reset-password", json={"token": token, "password": "anotherpass123"})
    assert again.status_code == 400
    assert client.post("/auth/login", json={"email": "gonly@example.com",
                                            "password": "resetpassword123"}).status_code == 200
    # logout revokes the token server-side
    out = client.post("/auth/logout", headers={"Authorization": f"Bearer {rp.json()['token']}"})
    assert out.status_code == 200
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {rp.json()['token']}"}).status_code == 401


# ----------------------------------------------------------------- WhatsApp
def test_whatsapp_link_send_question_mock_and_text_answer(client, auth):
    st = _storyteller(client, auth)
    r = client.post("/whatsapp/link", headers=auth,
                    json={"storyteller_id": st["id"], "phone": "+91 98765 43210"})
    assert r.status_code == 200 and r.json()["phone"] == PHONE and r.json()["linked"]
    assert r.json()["provider"] == "mock"

    sent = client.post("/whatsapp/send-question", headers=auth,
                       json={"storyteller_id": st["id"]})
    assert sent.status_code == 200, sent.text
    body = sent.json()
    assert body["status"] == "mock_logged" and body["question"]
    assert body["whatsapp_url"].startswith(f"https://wa.me/{PHONE}?text=")

    status = client.get(f"/whatsapp/status?storyteller_id={st['id']}", headers=auth).json()
    assert status["linked"] and status["awaiting_question"] == body["question"]

    # Storyteller answers with a WhatsApp text message -> chapter is created
    hook = client.post("/webhooks/whatsapp", json=_meta_text(
        PHONE, "Hamara ghar railway line ke paas tha. Subah maa chulha jalati thi "
               "aur poora aangan lakdi ke dhuein aur chai ki khushboo se bhar jaata tha."))
    assert hook.status_code == 200, hook.text
    processed = hook.json()["processed"][0]
    assert processed["linked"] and processed["chapter"]["title"]
    assert processed["next_question"]  # session advanced to the next question
    chapters = client.get(f"/chapters?storyteller_id={st['id']}", headers=auth).json()
    assert any(c["id"] == processed["chapter"]["id"] for c in chapters)


def test_whatsapp_voice_note_answer_mock_media(client, auth, monkeypatch):
    st = _storyteller(client, auth, name="Mummy WA")
    phone = "919123456780"
    client.post("/whatsapp/send-question", headers=auth,
                json={"storyteller_id": st["id"], "phone": phone})
    # Mock Meta media download: fake ogg bytes; transcription falls back to mock.
    monkeypatch.setattr(wa, "download_meta_media",
                        lambda media_id: (b"fake-ogg-voice-note", "audio/ogg"))
    hook = client.post("/webhooks/whatsapp", json=_meta_audio(phone))
    assert hook.status_code == 200, hook.text
    processed = hook.json()["processed"][0]
    assert processed["linked"] and processed["chapter"]["title"]
    chapters = client.get(f"/chapters?storyteller_id={st['id']}", headers=auth).json()
    assert len(chapters) == 1 and chapters[0]["body_markdown"]


def test_whatsapp_twilio_text_answer(client, auth):
    st = _storyteller(client, auth, name="Dada WA")
    phone = "919555444333"
    client.post("/whatsapp/send-question", headers=auth,
                json={"storyteller_id": st["id"], "phone": phone})
    hook = client.post("/webhooks/whatsapp/twilio", data={
        "From": f"whatsapp:+{phone}", "Body": "My first job was at the post office in 1978.",
        "NumMedia": "0"})
    assert hook.status_code == 200, hook.text
    assert hook.json()["linked"] and hook.json()["chapter"]["title"]


def test_whatsapp_unlinked_number_and_verify_challenge(client, monkeypatch):
    hook = client.post("/webhooks/whatsapp", json=_meta_text("910000000000", "hello"))
    assert hook.status_code == 200
    assert hook.json()["processed"][0]["linked"] is False
    # Meta verification challenge
    monkeypatch.setattr(settings, "meta_whatsapp_verify_token", "verify-me")
    ok = client.get("/webhooks/whatsapp", params={
        "hub.mode": "subscribe", "hub.verify_token": "verify-me",
        "hub.challenge": "challenge-42"})
    assert ok.status_code == 200 and ok.text == "challenge-42"
    bad = client.get("/webhooks/whatsapp", params={
        "hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "x"})
    assert bad.status_code == 403


def test_whatsapp_meta_signature_enforced_when_secret_set(client, auth, monkeypatch):
    st = _storyteller(client, auth, name="Sign WA")
    phone = "919777666555"
    client.post("/whatsapp/send-question", headers=auth,
                json={"storyteller_id": st["id"], "phone": phone})
    monkeypatch.setattr(settings, "meta_whatsapp_app_secret", "app-secret")
    payload = json.dumps(_meta_text(phone, "A signed answer about my childhood home.")).encode()
    sig = "sha256=" + hmac.new(b"app-secret", payload, hashlib.sha256).hexdigest()
    unsigned = client.post("/webhooks/whatsapp", content=payload,
                           headers={"Content-Type": "application/json"})
    assert unsigned.status_code == 403
    signed = client.post("/webhooks/whatsapp", content=payload,
                         headers={"Content-Type": "application/json",
                                  "X-Hub-Signature-256": sig})
    assert signed.status_code == 200 and signed.json()["processed"][0]["linked"]
