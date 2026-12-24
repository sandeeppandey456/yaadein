"""Review-feedback fixes: prompt progress, family-first questions, no-login
links, photos, original audio/QR share, story card, reactions."""
import io, uuid
from PIL import Image

def _user(client, name):
    email = f"{name.lower()}-{uuid.uuid4().hex[:8]}@example.com"
    r = client.post("/auth/register", json={"email": email, "password": "password123", "name": name})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["user"]

def _storyteller_book(client, auth, name="Dadi"):
    st = client.post("/storytellers", json={"display_name": name, "relation": "grandparent"}, headers=auth).json()
    book = client.post("/books", json={"storyteller_id": st["id"], "title": f"{name}'s Book"}, headers=auth).json()
    return st, book

def _record_chapter(client, auth, st_id, prompt_id=None):
    files = {"file": ("story.webm", b"fake-audio-bytes", "audio/webm")}
    data = {"storyteller_id": st_id}
    if prompt_id: data["prompt_id"] = prompt_id
    rec = client.post("/recordings", data=data, files=files, headers=auth)
    assert rec.status_code == 200, rec.text
    rid = rec.json()["id"]
    assert client.post(f"/recordings/{rid}/transcribe", headers=auth).status_code == 200
    ch = client.post(f"/chapters/from-recording/{rid}", headers=auth)
    assert ch.status_code == 200, ch.text
    return ch.json()

def test_answered_prompt_does_not_repeat(client):
    auth, _ = _user(client, "Owner1")
    st, _book = _storyteller_book(client, auth)
    nxt = client.get(f"/prompts/next?storyteller_id={st['id']}", headers=auth).json()
    assert nxt["kind"] == "prompt" and nxt["id"]
    ch = _record_chapter(client, auth, st["id"], prompt_id=nxt["id"])
    assert ch["prompt_id"] == nxt["id"] and ch["has_original_audio"]
    nxt2 = client.get(f"/prompts/next?storyteller_id={st['id']}", headers=auth).json()
    assert nxt2.get("id") != nxt["id"], "answered question repeated"

def test_family_question_first_weekly_and_whatsapp(client):
    auth, _ = _user(client, "Owner2")
    st, book = _storyteller_book(client, auth)
    priya, _u = _user(client, "Priya")
    # Priya must be a family member to ask
    inv = client.post(f"/books/{book['id']}/invites", json={"email": "priya@example.com", "role": "contributor"}, headers=auth).json()
    assert client.post("/invites/accept", json={"token": inv["invite_token"]}, headers=priya).status_code == 200
    q = client.post(f"/books/{book['id']}/questions",
                    json={"question": "What was your wedding day like?"}, headers=priya)
    assert q.status_code == 200, q.text
    # weekly preview prioritises it, phrased with asker name
    prev = client.get(f"/weekly-prompts/next?storyteller_id={st['id']}", headers=auth).json()
    assert prev["kind"] == "family" and "Priya wants to know" in prev["question"], prev
    assert "wedding day" in prev["message"]
    # WhatsApp send also picks it and marks asked
    sent = client.post("/whatsapp/send-question",
                       json={"storyteller_id": st["id"], "phone": "+91 98765 00001"}, headers=auth)
    assert sent.status_code == 200, sent.text
    assert sent.json()["kind"] == "family" and "Priya wants to know" in sent.json()["question"]
    qs = client.get(f"/books/{book['id']}/questions", headers=auth).json()
    assert qs[0]["status"] == "asked"
    # storyteller answers on WhatsApp -> chapter + question answered
    r = client.post("/webhooks/whatsapp/twilio",
                    data={"From": "whatsapp:+919876500001", "Body": "It rained all morning, and your grandfather arrived on a white horse."})
    assert r.status_code == 200, r.text
    assert r.json()["linked"] and r.json()["chapter"]["family_question_id"] == q.json()["id"]
    qs = client.get(f"/books/{book['id']}/questions", headers=auth).json()
    assert qs[0]["status"] == "answered"

def test_no_login_recording_link(client):
    auth, _ = _user(client, "Owner3")
    st, _book = _storyteller_book(client, auth)
    link = client.post("/recording-links", json={"storyteller_id": st["id"], "max_uses": 1}, headers=auth)
    assert link.status_code == 200, link.text
    token = link.json()["token"]
    info = client.get(f"/public/recording-links/{token}")
    assert info.status_code == 200 and info.json()["storyteller_name"] == "Dadi"
    assert info.json()["question"]
    r = client.post(f"/public/recording-links/{token}/recordings",
                    files={"file": ("story.webm", b"grandma-voice", "audio/webm")})
    assert r.status_code == 200, r.text
    assert r.json()["chapter"]["title"]
    # single-use link is now exhausted
    assert client.get(f"/public/recording-links/{token}").status_code == 410
    # owner got a notification
    notes = client.get("/notifications", headers=auth).json()
    assert any("recorded a new story" in n["message"] for n in notes)
    # bad token + revoke
    assert client.get("/public/recording-links/nope").status_code == 404
    link2 = client.post("/recording-links", json={"storyteller_id": st["id"]}, headers=auth).json()
    assert client.delete(f"/recording-links/{link2['id']}", headers=auth).status_code == 200
    assert client.get(f"/public/recording-links/{link2['token']}").status_code == 404
    # written answer via link
    link3 = client.post("/recording-links", json={"storyteller_id": st["id"]}, headers=auth).json()
    r = client.post(f"/public/recording-links/{link3['token']}/answers",
                    json={"text": "I still remember the smell of rain on hot earth."})
    assert r.status_code == 200, r.text

def _png_bytes():
    buf = io.BytesIO(); Image.new("RGB", (320, 240), (180, 120, 60)).save(buf, format="PNG")
    return buf.getvalue()

def test_photos_original_audio_card_and_print_qr(client):
    auth, _ = _user(client, "Owner4")
    st, book = _storyteller_book(client, auth)
    ch = _record_chapter(client, auth, st["id"])
    # photo upload + attach to chapter
    ph = client.post("/photos", data={"storyteller_id": st["id"], "chapter_id": ch["id"],
                                      "caption": "Dadi outside the old house"},
                     files={"file": ("dadi.png", _png_bytes(), "image/png")}, headers=auth)
    assert ph.status_code == 200, ph.text
    got = client.get(f"/chapters/{ch['id']}", headers=auth).json()
    assert got["photos"] and got["photos"][0]["caption"].startswith("Dadi outside")
    assert client.get(f"/photos/{ph.json()['id']}/file", headers=auth).status_code == 200
    # stranger cannot see photo / original audio
    stranger, _ = _user(client, "Stranger")
    assert client.get(f"/photos/{ph.json()['id']}/file", headers=stranger).status_code == 404
    assert client.get(f"/chapters/{ch['id']}/original-audio", headers=stranger).status_code == 404
    # owner hears original
    r = client.get(f"/chapters/{ch['id']}/original-audio", headers=auth)
    assert r.status_code == 200 and r.content == b"fake-audio-bytes"
    # public audio off until owner enables
    share = client.post(f"/chapters/{ch['id']}/audio-share", json={"enabled": True}, headers=auth)
    assert share.status_code == 200 and share.json()["url"], share.text
    token = share.json()["url"].rsplit("/", 1)[-1]
    info = client.get(f"/public/chapters/{token}")
    assert info.status_code == 200 and info.json()["has_original_audio"]
    assert client.get(f"/public/chapters/{token}/audio").content == b"fake-audio-bytes"
    # disabling revokes public access
    client.post(f"/chapters/{ch['id']}/audio-share", json={"enabled": False}, headers=auth)
    assert client.get(f"/public/chapters/{token}").status_code == 404
    # story card PNG
    card = client.get(f"/chapters/{ch['id']}/card.png", headers=auth)
    assert card.status_code == 200 and card.content[:8] == b"\x89PNG\r\n\x1a\n"
    # print PDF with photo + QR (owner consent via qr_audio=true)
    pdf = client.get(f"/books/{book['id']}/print.pdf?qr_audio=true", headers=auth)
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF" and len(pdf.content) > 3000
    # QR consent enabled the share again
    assert client.get(f"/public/chapters/{token}").status_code == 200

def test_photo_prompt_link(client):
    auth, _ = _user(client, "Owner5")
    st, _book = _storyteller_book(client, auth)
    ph = client.post("/photos", data={"storyteller_id": st["id"], "caption": "Wedding, 1968"},
                     files={"file": ("w.png", _png_bytes(), "image/png")}, headers=auth).json()
    link = client.post("/recording-links",
                       json={"storyteller_id": st["id"], "photo_id": ph["id"]}, headers=auth).json()
    info = client.get(f"/public/recording-links/{link['token']}").json()
    assert info["kind"] == "photo" and "Tell me about this picture" in info["question"]
    assert client.get(f"/public/recording-links/{link['token']}/photo").status_code == 200
    r = client.post(f"/public/recording-links/{link['token']}/recordings",
                    files={"file": ("s.webm", b"voice", "audio/webm")})
    assert r.status_code == 200, r.text
    ch = client.get(f"/chapters/{r.json()['chapter']['id']}", headers=auth).json()
    assert ch["photos"], "photo should attach to the chapter it inspired"

def test_reactions_notify_owner(client):
    auth, _ = _user(client, "Owner6")
    st, book = _storyteller_book(client, auth)
    ch = _record_chapter(client, auth, st["id"])
    rahul, _ = _user(client, "Rahul")
    inv = client.post(f"/books/{book['id']}/invites", json={"email": "rahul@example.com", "role": "viewer"}, headers=auth).json()
    client.post("/invites/accept", json={"token": inv["invite_token"]}, headers=rahul)
    r = client.post(f"/chapters/{ch['id']}/reactions", json={"kind": "listen"}, headers=rahul)
    assert r.status_code == 200 and r.json()["reactions"]["listen"] == 1
    r = client.post(f"/chapters/{ch['id']}/reactions", json={"kind": "heart"}, headers=rahul)
    assert r.json()["reactions"] == {"listen": 1, "heart": 1}
    # repeat listen de-dupes
    r = client.post(f"/chapters/{ch['id']}/reactions", json={"kind": "listen"}, headers=rahul)
    assert r.json()["reactions"]["listen"] == 1
    notes = client.get("/notifications", headers=auth).json()
    assert any("Rahul" in n["message"] and "listened" in n["message"] for n in notes), notes
    assert client.post("/notifications/read-all", headers=auth).status_code == 200
