"""Idempotent uploads, storyteller onboarding and token refresh."""


def test_ensure_storyteller_uses_user_name_and_is_stable(client):
    reg = client.post("/auth/register", json={
        "email": "onboard@example.com", "password": "password123", "name": "Meera"})
    headers = {"Authorization": f"Bearer {reg.json()['token']}"}
    first = client.post("/storytellers/ensure", headers=headers, json={}).json()
    assert first["display_name"] == "Meera" and first["relation"] == "self" and first["created"]
    second = client.post("/storytellers/ensure", headers=headers, json={"display_name": "Other"}).json()
    assert second["id"] == first["id"] and not second["created"]
    upd = client.patch(f"/storytellers/{first['id']}", headers=headers,
                       json={"display_name": "Nani", "language": "hi"})
    assert upd.status_code == 200 and upd.json()["display_name"] == "Nani" and upd.json()["language"] == "hi"


def test_recording_client_id_and_chapter_are_idempotent(client):
    reg = client.post("/auth/register", json={"email": "idem@example.com",
                                              "password": "password123", "name": "Idem"})
    auth = {"Authorization": f"Bearer {reg.json()['token']}"}
    st = client.post("/storytellers/ensure", headers=auth, json={}).json()
    files = {"file": ("story.webm", b"audio-bytes", "audio/webm")}
    data = {"storyteller_id": st["id"], "client_id": "offline-rec-1"}
    r1 = client.post("/recordings", data=data, files=files, headers=auth)
    assert r1.status_code == 200, r1.text
    r2 = client.post("/recordings", data=data, files=files, headers=auth)
    assert r2.status_code == 200 and r2.json()["id"] == r1.json()["id"]
    assert r2.json().get("deduplicated") is True
    # retrying transcription + chapter creation must not duplicate chapters
    assert client.post(f"/recordings/{r1.json()['id']}/transcribe", headers=auth).status_code == 200
    c1 = client.post(f"/chapters/from-recording/{r1.json()['id']}", headers=auth)
    c2 = client.post(f"/chapters/from-recording/{r1.json()['id']}", headers=auth)
    assert c1.status_code == 200 and c2.json()["id"] == c1.json()["id"]
    chapters = client.get(f"/chapters?storyteller_id={st['id']}", headers=auth).json()
    assert len(chapters) == 1


def test_refresh_extends_session_but_logout_revokes(client):
    reg = client.post("/auth/register", json={
        "email": "refresh@example.com", "password": "password123", "name": "R"})
    headers = {"Authorization": f"Bearer {reg.json()['token']}"}
    r = client.post("/auth/refresh", headers=headers)
    assert r.status_code == 200 and r.json()["token"]
    h2 = {"Authorization": f"Bearer {r.json()['token']}"}
    assert client.get("/auth/me", headers=h2).status_code == 200
    assert client.post("/auth/logout", headers=h2).status_code == 200
    assert client.get("/auth/me", headers=headers).status_code == 401
