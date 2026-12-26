"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { isLoggedIn, ensureStoryteller, uploadRecording, transcribe,
         chapterFromRecording, appendChapterRecording, appendChapterAnswer, followups,
         flushPendingRecordings } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { savePending } from "@/lib/pending";

/** Recording studio.
 *  Logged in: upload (with prompt_id, so the question is marked answered)
 *  -> transcribe -> chapter -> adaptive follow-up, whose answer is merged
 *  into the SAME chapter via /chapters/{id}/answers.
 *  Logged out: the audio is saved on this device (IndexedDB) and uploaded
 *  automatically after login — it is never silently lost. */
export default function Recorder({ question, hindi, promptId, familyQuestionId, chapterId }:
  { question: string; hindi?: string; promptId?: string; familyQuestionId?: string; chapterId?: string }) {
  const [state, setState] = useState<"idle" | "recording" | "done" | "working" | "saved" | "followup">("idle");
  const [url, setUrl] = useState(""); const [seconds, setSeconds] = useState(0);
  const [currentQ, setCurrentQ] = useState(question);
  const [chapter, setChapter] = useState<any>(null);
  const [followUp, setFollowUp] = useState(""); const [note, setNote] = useState("");
  const [answeringFollowUp, setAnsweringFollowUp] = useState(false);
  const [written, setWritten] = useState("");
  const [savedReason, setSavedReason] = useState<"logged-out" | "upload-failed">("logged-out");
  const { user, loading: authLoading } = useAuth();
  // Logged in = token present (same key for Google + email) OR auth
  // provider has a user. Never trust a stale render-time check alone:
  // createChapter re-reads the token at click time.
  const loggedIn = Boolean(user) || isLoggedIn();
  const blobRef = useRef<Blob | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]); const timer = useRef<any>(null);
  const clientIdRef = useRef<string>("");

  async function start() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(stream);
    chunks.current = [];
    clientIdRef.current = (typeof crypto !== "undefined" && "randomUUID" in crypto)
      ? (crypto as any).randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    rec.ondataavailable = e => chunks.current.push(e.data);
    rec.onstop = () => {
      blobRef.current = new Blob(chunks.current, { type: rec.mimeType });
      setUrl(URL.createObjectURL(blobRef.current));
      stream.getTracks().forEach(t => t.stop());
      setState("done");
    };
    recRef.current = rec; rec.start(); setState("recording"); setSeconds(0);
    timer.current = setInterval(() => setSeconds(s => s + 1), 1000);
  }
  function stop() { clearInterval(timer.current); recRef.current?.stop(); }

  async function keepPending(recordingId?: string, storytellerId?: string) {
    if (!blobRef.current) return false;
    try {
      const targetChapterId = chapterId || (answeringFollowUp ? chapter?.id : undefined);
      const saved = await savePending({ blob: blobRef.current, question: currentQ,
                          promptId, familyQuestionId, chapterId: targetChapterId,
                          storytellerId, ownerId: user?.id ?? null,
                          clientId: clientIdRef.current || undefined,
                          storedRecordingId: recordingId });
      return Boolean(saved);
    } catch { return false; }
  }

  async function createChapter() {
    if (!blobRef.current) return;
    if (!isLoggedIn()) {
      setSavedReason("logged-out");
      const kept = await keepPending();
      setNote(kept
        ? "Saved on this device. Log in (free) and we'll turn it into your chapter automatically — nothing is lost."
        : "We couldn't save this recording on your device. Please log in first, then record again.");
      setState("saved"); return;
    }
    setState("working"); setNote("Uploading your story…");
    let uploadedId: string | undefined;
    let storytellerId: string | undefined;
    try {
      const st = await ensureStoryteller();
      storytellerId = st.id;
      // Follow-up answers merge into the original chapter, never a new one.
      const rec = await uploadRecording(st.id, blobRef.current,
        answeringFollowUp ? undefined : promptId,
        { familyQuestionId, clientId: clientIdRef.current || undefined });
      uploadedId = rec.id;
      setNote("Listening and transcribing…");
      const tr = await transcribe(rec.id);
      if (chapterId) {
        setNote("Weaving your new answer into the chapter…");
        const merged = await appendChapterRecording(chapterId, rec.id,
          "Additional answer to this question, recorded later — weave in the new details.");
        setChapter(merged);
        setNote("Added — your chapter now includes this answer too. You can add more any time.");
        setState("followup"); return;
      }
      if (answeringFollowUp && chapter?.id) {
        setNote("Weaving your answer into the chapter…");
        const merged = await appendChapterRecording(chapter.id, rec.id,
          `This answers the follow-up question: “${currentQ}”`);
        setChapter(merged); setAnsweringFollowUp(false); setFollowUp("");
        setNote("Added to your chapter — it now includes this memory too.");
        setState("followup"); return;
      }
      setNote("Writing your chapter…");
      const ch = await chapterFromRecording(rec.id);
      setChapter(ch);
      try {
        const fu = await followups(tr.text, currentQ);
        setFollowUp(fu.follow_ups?.[0] || "");
      } catch { setFollowUp(""); }
      setState("followup");
    } catch (e: any) {
      setSavedReason("upload-failed");
      const kept = await keepPending(uploadedId, storytellerId);
      setNote((e?.message || "Backend unreachable.") + (kept
        ? " Your recording is saved on this device and tied to your account — tap Retry upload and we'll try again."
        : ""));
      setState("saved");
    }
  }
  async function retryUpload() {
    setState("working"); setNote("Retrying upload…");
    const r = await flushPendingRecordings(user?.id, setNote);
    if (r.chapters.length) {
      setChapter(r.chapters[r.chapters.length - 1]); setFollowUp("");
      setNote("Uploaded — your chapter is ready.");
      setState("followup");
    } else if (r.errors.length > 0) {
      setNote(`Still couldn't upload: ${r.errors[0] || "unknown error"}. ` +
              "Your recording is safe on this device.");
      setState("saved");
    } else {
      setNote("This recording is already uploaded — open your book to read it.");
      setState("saved");
    }
  }
  async function addWritten() {
    if (!chapterId || !written.trim()) return;
    setState("working"); setNote("Weaving your written answer into the chapter…");
    try {
      const merged = await appendChapterAnswer(chapterId, written.trim());
      setChapter(merged); setWritten("");
      setNote("Added — your chapter now includes this answer too.");
      setState("followup");
    } catch (e: any) { setNote(e?.message || "Could not add that answer."); setState("idle"); }
  }
  function answerFollowUp() {
    setCurrentQ(followUp); setAnsweringFollowUp(true);
    setUrl(""); blobRef.current = null; setState("idle");
  }

  return (
    <div className="promptcard">
      <div className="badge">Take your time — 2 to 5 minutes is perfect</div>
      <p className="q">{currentQ}</p>
      {hindi && currentQ === question && <p className="hi">{hindi}</p>}
      <p className="followups">Follow-ups we may ask: What happened next? · Who else was there? · Why does this memory stay with you?</p>

      {chapterId && state === "idle" && <p className="badge">➕ Adding to your existing chapter — new details will be woven in, nothing is replaced</p>}
      {state === "idle" && <><button className="recbtn" onClick={start} aria-label="Start recording">🎙️</button>
        <p>Tap to start telling your story</p>
        <p style={{ color: "var(--muted)", fontSize: 14 }}>Your own recordings let Yaadein narrate your chapters
          and audiobook in your cloned voice. You can manage voice consent in Settings.</p>
        {!authLoading && !loggedIn && <p style={{ color: "var(--muted)" }}>
          No account yet? Record anyway — we&apos;ll keep it safe on this device and
          turn it into a chapter as soon as you <Link href="/login?next=/record" style={{ color: "var(--accent)" }}>log in</Link>.</p>}</>}
      {chapterId && state === "idle" && loggedIn && (
        <div style={{ marginTop: 22, textAlign: "left" }}>
          <label>…or add a written answer</label>
          <textarea rows={4} value={written} onChange={e => setWritten(e.target.value)}
            placeholder="Remembered something you missed the first time? Write it here."
            style={{ width: "100%", fontFamily: "inherit", fontSize: 16, padding: 12,
                     border: "1px solid var(--line)", borderRadius: 10, margin: "6px 0 12px" }} />
          <button className="btn secondary" disabled={!written.trim()} onClick={addWritten}>
            ➕ Add written answer to chapter</button>
        </div>)}
      {state === "recording" && <><div className="wave on">{Array.from({ length: 28 }).map((_, i) =>
        <span key={i} style={{ animationDelay: `${(i % 7) * 0.12}s` }} />)}</div>
        <button className="recbtn recording" onClick={stop} aria-label="Stop recording">⏹</button>
        <p>Recording… {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} — tap to finish</p></>}
      {state === "done" && <>
        <p>Listen back before we turn it into a chapter:</p>
        <audio controls src={url} style={{ width: "100%", margin: "14px 0" }} />
        <button className="btn" onClick={createChapter}>{chapterId ? "➕ Add this answer to my chapter" : "✨ Create my chapter"}</button>{" "}
        <button className="btn secondary" onClick={() => { setState("idle"); setUrl(""); }}>Record again</button></>}
      {state === "working" && <p style={{ fontSize: 20 }}>{note}</p>}
      {state === "followup" && <>
        <p style={{ fontSize: 22 }}>✨ Chapter created: “{chapter?.title}”</p>
        {chapter?.summary && <p style={{ color: "var(--muted)" }}>{chapter.summary}</p>}
        {note && <p style={{ color: "var(--accent)" }}>{note}</p>}
        {followUp && <div style={{ margin: "24px 0" }}>
          <div className="badge">One more thing…</div>
          <p className="q" style={{ fontSize: 24 }}>{followUp}</p>
          <button className="btn" onClick={answerFollowUp}>🎙️ Answer this too</button>
          <p style={{ color: "var(--muted)" }}>Your answer will be woven into this same chapter.</p></div>}
        {chapter?.id && <Link href={`/chapter/${chapter.id}`} className="btn">Read my chapter →</Link>}{" "}
        <Link href="/book" className="btn secondary">Open my book →</Link></>}
      {state === "saved" && <>
        <p style={{ fontSize: 20 }}>💾 Your recording is saved — not lost.</p>
        {loggedIn ? <>
          <p style={{ color: "var(--muted)" }}>{note}</p>
          <button className="btn" onClick={retryUpload}>↻ Retry upload</button>{" "}
          <Link href="/dashboard" className="btn secondary">Go to my dashboard</Link>
        </> : <>
          <p style={{ color: "var(--muted)" }}>{user
              ? "Your session expired, so this was saved on this device. Log in again and it will upload automatically."
              : note}{" "}
            <Link href="/login?next=/dashboard" style={{ color: "var(--accent)" }}>Log in or create a free account</Link>{" "}
            and it becomes a real chapter automatically.</p>
          <Link href="/chapter/demo-1" className="btn secondary">Meanwhile, read the sample chapter →</Link>
        </>}</>}
    </div>
  );
}
