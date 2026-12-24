import io, zipfile

def _book_with_chapter(client, auth, name="Papa"):
    st = client.post("/storytellers", json={"display_name": name, "relation": "father"}, headers=auth).json()
    ch = client.post("/chapters/from-transcript", headers=auth, json={
        "storyteller_id": st["id"],
        "transcript": "We lived near the railway line. Mother lit the chulha at dawn and the courtyard smelled of wood smoke and chai."}).json()
    book = client.post("/books", headers=auth, json={"storyteller_id": st["id"], "title": "Papa Ki Kahani"}).json()
    return st, ch, book

def _register(client, email):
    r = client.post("/auth/register", json={"email": email, "password": "password123", "name": "Family"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}

def test_family_invite_accept_comment_question(client, auth):
    st, ch, book = _book_with_chapter(client, auth)
    inv = client.post(f"/books/{book['id']}/invites", headers=auth,
                      json={"email": "beti@example.com", "role": "contributor"})
    assert inv.status_code == 200 and inv.json()["invite_url"].endswith(inv.json()["invite_token"])
    token = inv.json()["invite_token"]
    assert client.get(f"/invites/{token}").json()["book_title"] == "Papa Ki Kahani"
    fam = _register(client, "beti@example.com")
    # not a member yet
    assert client.get(f"/chapters/{ch['id']}/comments", headers=fam).status_code == 404
    acc = client.post("/invites/accept", headers=fam, json={"token": token})
    assert acc.status_code == 200 and acc.json()["status"] == "accepted"
    members = client.get(f"/books/{book['id']}/members", headers=fam).json()
    assert {m["role"] for m in members} == {"owner", "contributor"}
    assert any(b["id"] == book["id"] and b["role"] == "contributor"
               for b in client.get("/books", headers=fam).json())
    c = client.post(f"/chapters/{ch['id']}/comments", headers=fam, json={"body": "I remember that courtyard! ❤️"})
    assert c.status_code == 200
    comments = client.get(f"/chapters/{ch['id']}/comments", headers=auth).json()
    assert comments[-1]["body"].startswith("I remember")
    q = client.post(f"/books/{book['id']}/questions", headers=fam,
                    json={"question": "Papa, tell us about your first bicycle?"})
    assert q.status_code == 200
    assert client.get(f"/books/{book['id']}/questions", headers=auth).json()[0]["question"].endswith("bicycle?")
    # stranger cannot comment
    stranger = _register(client, "stranger@example.com")
    assert client.post(f"/chapters/{ch['id']}/comments", headers=stranger,
                       json={"body": "hi"}).status_code == 404

def test_weekly_prompt_settings_and_run_mock(client, auth):
    st = client.post("/storytellers", json={"display_name": "Mummy", "relation": "mother"}, headers=auth).json()
    s = client.put("/weekly-prompts/settings", headers=auth, json={
        "storyteller_id": st["id"], "enabled": True, "channel": "both", "weekday": 6,
        "email": "mummy@example.com", "phone": "+91 98765 43210", "language": "hi"})
    assert s.status_code == 200 and s.json()["enabled"]
    nxt = client.get(f"/weekly-prompts/next?storyteller_id={st['id']}&language=hi", headers=auth).json()
    assert nxt["question"] and nxt["whatsapp_url"].startswith("https://wa.me/919876543210?text=")
    run = client.post("/weekly-prompts/run", headers=auth, json={"storyteller_id": st["id"], "force": True}).json()
    deliveries = run["results"][0]["deliveries"]
    assert {d["channel"]: d["status"] for d in deliveries} == {"email": "mock_logged", "whatsapp": "link_generated"}
    # not due again immediately without force
    run2 = client.post("/weekly-prompts/run", headers=auth, json={"storyteller_id": st["id"]}).json()
    assert run2["results"][0]["status"] in ("not_due",) or run2["results"] == []

def test_print_pdf_cover_and_audiobook(client, auth):
    st, ch, book = _book_with_chapter(client, auth, name="Dada")
    pdf = client.get(f"/books/{book['id']}/print.pdf", headers=auth)
    assert pdf.status_code == 200 and pdf.content[:5] == b"%PDF-" and len(pdf.content) > 2000
    cover = client.get(f"/books/{book['id']}/cover.pdf", headers=auth)
    assert cover.status_code == 200 and cover.content[:5] == b"%PDF-"
    z = client.get(f"/books/{book['id']}/audiobook?format=zip", headers=auth)
    assert z.status_code == 200
    names = zipfile.ZipFile(io.BytesIO(z.content)).namelist()
    assert "playlist.m3u" in names and any(n.endswith(".wav") for n in names)
    mp3 = client.get(f"/books/{book['id']}/audiobook?format=mp3", headers=auth)
    # ffmpeg present in dev/CI image -> real MP3; otherwise a clean 501
    assert mp3.status_code in (200, 501)
    if mp3.status_code == 200:
        assert mp3.headers["content-type"].startswith("audio/mpeg") and len(mp3.content) > 500

def test_prompt_translations(client):
    langs = {l["code"] for l in client.get("/languages").json()}
    assert {"en", "hi", "ta", "te", "bn", "mr"} <= langs
    for code in ("ta", "te", "bn", "mr"):
        prompts = client.get(f"/prompts?language={code}").json()
        core = [p for p in prompts if p["translations"].get(code)]
        assert len(core) >= 9, code
        assert all(p["question"] == p["translations"][code] for p in core)
