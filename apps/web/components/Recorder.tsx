"use client";
import { useRef, useState } from "react";
import Link from "next/link";

export default function Recorder({ question, hindi }: { question: string; hindi?: string }) {
  const [state, setState] = useState<"idle" | "recording" | "done" | "saved">("idle");
  const [url, setUrl] = useState<string>("");
  const [seconds, setSeconds] = useState(0);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<any>(null);

  async function start() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(stream);
    chunks.current = [];
    rec.ondataavailable = e => chunks.current.push(e.data);
    rec.onstop = () => {
      setUrl(URL.createObjectURL(new Blob(chunks.current, { type: rec.mimeType })));
      stream.getTracks().forEach(t => t.stop());
      setState("done");
    };
    recRef.current = rec; rec.start(); setState("recording"); setSeconds(0);
    timer.current = setInterval(() => setSeconds(s => s + 1), 1000);
  }
  function stop() { clearInterval(timer.current); recRef.current?.stop(); }

  return (
    <div className="promptcard">
      <div className="badge">Take your time — 2 to 5 minutes is perfect</div>
      <p className="q">{question}</p>
      {hindi && <p className="hi">{hindi}</p>}
      <p className="followups">Follow-ups we may ask: What happened next? · Who else was there? · Why does this memory stay with you?</p>

      {state === "idle" && <><button className="recbtn" onClick={start} aria-label="Start recording">🎙️</button><p>Tap to start telling your story</p></>}
      {state === "recording" && <><div className="wave on">{Array.from({length:28}).map((_,i)=><span key={i} style={{animationDelay:`${(i%7)*0.12}s`}}/>)}</div><button className="recbtn recording" onClick={stop} aria-label="Stop recording">⏹</button>
        <p>Recording… {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} — tap to finish</p></>}
      {state === "done" && <>
        <p>Listen back before we turn it into a chapter:</p>
        <audio controls src={url} style={{ width: "100%", margin: "14px 0" }} />
        <button className="btn" onClick={() => setState("saved")}>✨ Create my chapter</button>{" "}
        <button className="btn secondary" onClick={() => { setState("idle"); setUrl(""); }}>Record again</button>
      </>}
      {state === "saved" && <>
        <p style={{ fontSize: 20 }}>Your story is being written into a chapter…</p>
        <p style={{ color: "var(--muted)" }}>In demo mode, explore the sample chapter. With the backend connected,
          this uploads the recording for transcription and chapter writing.</p>
        <Link href="/chapter/demo-1" className="btn">Read the chapter →</Link>
      </>}
    </div>
  );
}
