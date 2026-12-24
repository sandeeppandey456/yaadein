"""Editable chapters: LLM regeneration, version history, append, restore."""

def _chapter(client, auth, name="Editor Papa"):
    st = client.post("/storytellers", json={"display_name": name, "relation": "father"}, headers=auth).json()
    ch = client.post("/chapters/from-transcript", headers=auth, json={
        "storyteller_id": st["id"],
        "transcript": "We lived near the railway line. Mother cooked on a chulha. "
                      "Trains passed at dawn. We counted the coaches every morning."}).json()
    return st, ch

def test_edit_answer_regenerates_and_versions(client, auth):
    st, ch = _chapter(client, auth)
    assert ch["version"] == 1 and "railway" in ch["source_text"]
    # enrol + listen so narration is cached
    client.post("/voice/enrol", headers=auth, json={"storyteller_id": st["id"], "consent_given": True})
    assert client.post(f"/chapters/{ch['id']}/listen", headers=auth).status_code == 200
    assert client.get(f"/chapters/{ch['id']}", headers=auth).json()["has_audio"] is True

    r = client.patch(f"/chapters/{ch['id']}", headers=auth, json={
        "edited_answer": "We lived near the railway line. Mother cooked on a chulha. "
                         "One winter, father brought home a red bicycle and we rode it to the river.",
        "instruction": "add the bicycle detail"})
    assert r.status_code == 200, r.text
    updated = r.json()
    assert "bicycle" in updated["body_markdown"] and "bicycle" in updated["source_text"]
    assert updated["version"] == 2
    assert updated["has_audio"] is False  # narration cache invalidated

    versions = client.get(f"/chapters/{ch['id']}/versions", headers=auth).json()
    assert [v["version"] for v in versions] == [2, 1]
    assert "bicycle" not in versions[1]["body_markdown"]
    assert versions[0]["instruction"] == "add the bicycle detail"

    # instruction-only edit (make it shorter)
    r2 = client.patch(f"/chapters/{ch['id']}", headers=auth, json={"instruction": "make it shorter"})
    assert r2.status_code == 200 and r2.json()["version"] == 3

    # restore original
    r3 = client.post(f"/chapters/{ch['id']}/versions/1/restore", headers=auth)
    assert r3.status_code == 200, r3.text
    assert "bicycle" not in r3.json()["body_markdown"]
    assert r3.json()["version"] == 4  # restore itself is versioned

def test_append_answer_merges(client, auth):
    st, ch = _chapter(client, auth, "Append Papa")
    r = client.post(f"/chapters/{ch['id']}/answers", headers=auth, json={
        "text": "Years later I returned and the house was gone, but the neem tree still stood."})
    assert r.status_code == 200, r.text
    assert "neem tree" in r.json()["body_markdown"]
    assert "railway" in r.json()["body_markdown"]  # original material kept
    assert r.json()["version"] == 2
    assert client.post(f"/chapters/{ch['id']}/answers", headers=auth, json={}).status_code == 400

def test_non_owner_cannot_edit(client, auth):
    st, ch = _chapter(client, auth, "Owner Papa")
    other = client.post("/auth/register", json={
        "email": "stranger-edit@example.com", "password": "password123", "name": "Stranger"}).json()
    h = {"Authorization": f"Bearer {other['token']}"}
    assert client.patch(f"/chapters/{ch['id']}", headers=h,
                        json={"edited_answer": "hijacked"}).status_code == 404
    assert client.post(f"/chapters/{ch['id']}/answers", headers=h,
                       json={"text": "hijacked"}).status_code == 404
    assert client.get(f"/chapters/{ch['id']}/versions", headers=h).status_code == 404
    assert client.post(f"/chapters/{ch['id']}/versions/1/restore", headers=h).status_code == 404
