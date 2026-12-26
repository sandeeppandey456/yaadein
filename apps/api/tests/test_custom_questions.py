"""Guided bank coverage + per-account custom journey questions."""
import io


def _register(client, email, name="Tester"):
    r = client.post("/auth/register", json={
        "email": email, "password": "password123", "name": name})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_prompt_bank_has_multiple_questions_per_stage(client):
    prompts = client.get("/prompts").json()
    by_stage = {}
    for p in prompts:
        by_stage.setdefault(p["stage"], []).append(p)
        assert p["is_custom"] is False
    expected = {"childhood", "family", "school", "youth", "work", "love",
                "struggles", "turning_points", "wisdom"}
    assert set(by_stage) == expected
    assert all(len(rows) >= 8 for rows in by_stage.values())
    assert all(p["follow_ups"] for p in prompts)


def test_custom_question_crud_and_private_scope(client):
    auth = _register(client, "custom-journey@example.com", "Meera")
    other = _register(client, "other-journey@example.com", "Other")
    created = client.post("/prompts/mine", headers=auth, json={
        "question": "  What did my grandmother cook on rainy days?  ",
        "question_hi": "बारिश के दिन दादी क्या पकाती थीं?",
        "stage": "family",
    })
    assert created.status_code == 200, created.text
    q = created.json()
    assert q["is_custom"] is True
    assert q["question_en"] == "What did my grandmother cook on rainy days?"
    assert q["stage"] == "family" and q["question_hi"] == "बारिश के दिन दादी क्या पकाती थीं?"
    # Private to its author: public bank and another account do not see it.
    assert all(p["id"] != q["id"] for p in client.get("/prompts").json())
    assert client.get("/prompts/mine").status_code == 401
    assert q["id"] not in [p["id"] for p in client.get("/prompts/mine", headers=other).json()]
    assert client.patch(f"/prompts/mine/{q['id']}", headers=other,
                        json={"question": "Hijacked?"}).status_code == 404
    assert client.delete(f"/prompts/mine/{q['id']}", headers=other).status_code == 404
    # Duplicate in the same section is de-duplicated.
    dup = client.post("/prompts/mine", headers=auth, json={
        "question": "what did my grandmother cook on rainy days?",
        "stage": "family"}).json()
    assert dup["id"] == q["id"]
    # Update works for own question.
    upd = client.patch(f"/prompts/mine/{q['id']}", headers=auth, json={
        "question": "What did Dadi cook on rainy days?", "stage": "childhood"})
    assert upd.status_code == 200 and upd.json()["stage"] == "childhood"
    # Moving another question into a section where the same question already exists is blocked.
    same_elsewhere = client.post("/prompts/mine", headers=auth, json={
        "question": "What did Dadi cook on rainy days?", "stage": "family"}).json()
    assert same_elsewhere["id"] != q["id"]
    moved = client.patch(f"/prompts/mine/{same_elsewhere['id']}", headers=auth,
                         json={"stage": "childhood"})
    assert moved.status_code == 409
    # Unused custom question can be deleted.
    unused = client.post("/prompts/mine", headers=auth, json={
        "question": "Which song reminds me of summer?", "stage": "youth"}).json()
    assert client.delete(f"/prompts/mine/{unused['id']}", headers=auth).status_code == 200
    assert all(p["id"] != unused["id"] for p in client.get("/prompts/mine", headers=auth).json())


def test_custom_question_is_answerable_and_shows_in_journey(client):
    auth = _register(client, "custom-answer@example.com", "Rohan")
    other = _register(client, "custom-answer-other@example.com", "Other")
    q = client.post("/prompts/mine", headers=auth, json={
        "question": "What did my first bicycle feel like?", "stage": "childhood"}).json()
    st = client.post("/storytellers", headers=auth, json={
        "display_name": "Rohan", "relation": "self"}).json()
    # Another account cannot upload an answer against my custom question.
    other_st = client.post("/storytellers", headers=other, json={
        "display_name": "Other", "relation": "self"}).json()
    stolen = client.post("/recordings", headers=other,
                         data={"storyteller_id": other_st["id"], "prompt_id": q["id"]},
                         files={"file": ("story.webm", io.BytesIO(b"audio"), "audio/webm")})
    assert stolen.status_code == 404
    up = client.post("/recordings", headers=auth,
                     data={"storyteller_id": st["id"], "prompt_id": q["id"]},
                     files={"file": ("story.webm", io.BytesIO(b"my-audio"), "audio/webm")})
    assert up.status_code == 200, up.text
    rec = up.json()
    assert client.post(f"/recordings/{rec['id']}/transcribe", headers=auth).status_code == 200
    ch = client.post(f"/chapters/from-recording/{rec['id']}", headers=auth)
    assert ch.status_code == 200, ch.text
    assert ch.json()["stage"] == "childhood"
    journey = client.get(f"/storytellers/{st['id']}/journey", headers=auth).json()
    assert q["id"] in journey["progress"]
    prog = journey["progress"][q["id"]]
    assert prog["answered"] is True and prog["is_custom"] is True
    assert prog["chapter_id"] == ch.json()["id"]
    # Answered custom questions are protected from deletion.
    assert client.delete(f"/prompts/mine/{q['id']}", headers=auth).status_code == 409
    # Built-in question helpers still work with custom rows present.
    nxt = client.get(f"/prompts/next?storyteller_id={st['id']}", headers=auth)
    assert nxt.status_code == 200 and nxt.json()["id"] != q["id"]
