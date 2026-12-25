"""Original answers + transcripts per chapter, journey progress, multi-round add."""
import io

def _setup(client, auth, name="Answers Papa"):
    st = client.post("/storytellers", json={"display_name": name, "relation": "father"}, headers=auth).json()
    prompts = client.get("/prompts").json()
    p = prompts[0]
    up = client.post("/recordings", headers=auth,
                     data={"storyteller_id": st["id"], "prompt_id": p["id"]},
                     files={"file": ("story.webm", io.BytesIO(b"fake-audio-1"), "audio/webm")})
    assert up.status_code == 200, up.text
    rec = up.json()
    assert client.post(f"/recordings/{rec['id']}/transcribe", headers=auth).status_code == 200
    ch = client.post(f"/chapters/from-recording/{rec['id']}", headers=auth)
    assert ch.status_code == 200, ch.text
    return st, p, rec, ch.json()

def test_chapter_answers_list_audio_transcript(client, auth):
    st, p, rec, ch = _setup(client, auth)
    r = client.get(f"/chapters/{ch['id']}/answers", headers=auth)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["question"] == p["question_en"]
    assert len(data["answers"]) == 1
    a = data["answers"][0]
    assert a["recording_id"] == rec["id"] and a["is_original"] and a["transcript"]
    assert a["created_at"]
    audio = client.get(a["audio_path"], headers=auth)
    assert audio.status_code == 200 and audio.content == b"fake-audio-1"

def test_add_second_round_recording_merges_and_lists(client, auth):
    st, p, rec, ch = _setup(client, auth, "Rounds Papa")
    up = client.post("/recordings", headers=auth,
                     data={"storyteller_id": st["id"], "prompt_id": p["id"]},
                     files={"file": ("more.webm", io.BytesIO(b"fake-audio-2"), "audio/webm")}).json()
    r = client.post(f"/chapters/{ch['id']}/answers", headers=auth,
                    json={"recording_id": up["id"], "instruction": "additional answer"})
    assert r.status_code == 200, r.text
    answers = client.get(f"/chapters/{ch['id']}/answers", headers=auth).json()["answers"]
    assert [a["round"] for a in answers] == [1, 2]
    assert answers[1]["recording_id"] == up["id"] and answers[1]["transcript"]
    assert client.get(answers[1]["audio_path"], headers=auth).content == b"fake-audio-2"
    # written add also works, history preserved
    assert client.post(f"/chapters/{ch['id']}/answers", headers=auth,
                       json={"text": "One more detail I remembered later."}).status_code == 200
    versions = client.get(f"/chapters/{ch['id']}/versions", headers=auth).json()
    assert len(versions) >= 3

def test_journey_progress_real_state(client, auth):
    st, p, rec, ch = _setup(client, auth, "Journey Papa")
    r = client.get(f"/storytellers/{st['id']}/journey", headers=auth)
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["answered_count"] == 1 and j["total"] >= 40
    prog = j["progress"][p["id"]]
    assert prog["answered"] is True and prog["chapter_id"] == ch["id"]
    assert prog["answers_count"] == 1 and prog["chapter_title"] == ch["title"]
    others = [v for k, v in j["progress"].items() if k != p["id"]]
    assert all(v["answered"] is False and v["chapter_id"] is None for v in others)

def test_answers_and_journey_access_control(client, auth):
    st, p, rec, ch = _setup(client, auth, "Private Papa")
    other = client.post("/auth/register", json={
        "email": "stranger-answers@example.com", "password": "password123", "name": "Stranger"}).json()
    h = {"Authorization": f"Bearer {other['token']}"}
    assert client.get(f"/chapters/{ch['id']}/answers", headers=h).status_code == 404
    assert client.get(f"/chapters/{ch['id']}/answers/{rec['id']}/audio", headers=h).status_code == 404
    assert client.get(f"/storytellers/{st['id']}/journey", headers=h).status_code == 404
