"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { isLoggedIn, ensureStoryteller, uploadRecording, transcribe,
         chapterFromRecording, followups } from "@/lib/api";

/** Recording studio. Logged in + backend reachable: upload -> transcribe ->
 *  chapter -> adaptive LLM follow-up question you can answer by voice.
 *  Otherwise: graceful demo mode. */
export default function Recorder({ question, hindi }: { question: string; hindi?: string }) {
  const [state, setState] = useState<"idle" | "recording" | "done" | "working" | "saved" | "followup">("idle");
  const [url, setUrl] = useState(""); const [seconds, setSeconds] = useState(0);
  const [currentQ, setCurrentQ] = useState(question);
  const [chapter, setChapter] = useState<any>(null);
  const [followUp, setFollowUp] = useState(""); const [note, setNote] = useState("");
  const blobRef = useRef<Blob | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]); const timer = useRef<any>(null);

  async function start() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(stream);
    chunks.current = [];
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

  async function createChapter() {
    if (!isLoggedIn() || !blobRef.current) { setState("saved"); return; }
    setState("working"); setNote("Uploading your story…");
    try {
      const st = await ensureStoryteller();
      const rec = await uploadRecording(st.id, blobRef.current);
      setNote("Listening and transcribing…");
      const tr = await transcribe(rec.id);
      setNote("Writing your chapter…");
      const ch = await chapterFromRecording(rec.id);
      setChapter(ch);
      // Adaptive interviewer: one follow-up based on what they just said.
      try {
        const fu = await followups(tr.text, currentQ);
        setFollowUp(fu.follow_ups?.[0] || "");
      } catch { setFollowUp(""); }
      setState("followup");
    } catch (e: any) {
      setNote(e?.message || "Backend unreachable — showing demo instead.");
      setState("saved");
    }
  }
  function answerFollowUp() {
    setCurrentQ(followUp); setFollowUp(""); setUrl(""); blobRef.current = null; setState("idle");
  }

  return (
    <div className="promptcard">
      <div className="badge">Take your time — 2 to 5 minutes is perfect</div>
      <p className="q">{currentQ}</p>
      {hindi && currentQ === question && <p className="hi">{hindi}</p>}
      <p className="followups">Follow-ups we may ask: What happened next? · Who else was there? · Why does this memory stay with you?</p>

      {state === "idle" && <><button className="recbtn" onClick={start} aria-label="Start recording">🎙️</button>
        <p>Tap to start telling your story</p>
        {!isLoggedIn() && <p style={{ color: "var(--muted)" }}>
          <Link href="/login?next=/record" style={{ color: "var(--accent)" }}>Log in</Link> to save it as a real chapter — or just try the demo.</p>}</>}
      {state === "recording" && <><div className="wave on">{Array.from({ length: 28 }).map((_, i) =>
        <span key={i} style={{ animationDelay: `${(i % 7) * 0.12}s` }} />)}</div>
        <button className="recbtn recording" onClick={stop} aria-label="Stop recording">⏹</button>
        <p>Recording… {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} — tap to finish</p></>}
      {state === "done" && <>
        <p>Listen back before we turn it into a chapter:</p>
        <audio controls src={url} style={{ width: "100%", margin: "14px 0" }} />
        <button className="btn" onClick={createChapter}>✨ Create my chapter</button>{" "}
        <button className="btn secondary" onClick={() => { setState("idle"); setUrl(""); }}>Record again</button></>}
      {state === "working" && <p style={{ fontSize: 20 }}>{note}</p>}
      {state === "followup" && <>
        <p style={{ fontSize: 22 }}>✨ Chapter created: “{chapter?.title}”</p>
        {chapter?.summary && <p style={{ color: "var(--muted)" }}>{chapter.summary}</p>}
        {followUp && <div style={{ margin: "24px 0" }}>
          <div className="badge">One more thing…</div>
          <p className="q" style={{ fontSize: 24 }}>{followUp}</p>
          <button className="btn" onClick={answerFollowUp}>🎙️ Answer this too</button></div>}
        <Link href="/book" className="btn secondary">Open my book →</Link></>}
      {state === "saved" && <>
        <p style={{ fontSize: 20 }}>Your story is being written into a chapter…</p>
        <p style={{ color: "var(--muted)" }}>{note || "In demo mode, explore the sample chapter."}{" "}
          <Link href="/login?next=/record" style={{ color: "var(--accent)" }}>Log in</Link> with the backend
          running to save real chapters.</p>
        <Link href="/chapter/demo-1" className="btn">Read the sample chapter →</Link></>}
    </div>
  );
}
