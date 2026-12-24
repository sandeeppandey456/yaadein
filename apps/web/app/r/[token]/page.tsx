"use client";
import { use, useEffect, useRef, useState } from "react";
import { publicLinkInfo, publicLinkRecord, publicLinkAnswer, API_BASE } from "@/lib/api";

/** No-login recording link: a grandparent taps it (e.g. from WhatsApp),
 *  sees one warm question, and just speaks. No password, no account. */
export default function RecordLink({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [info, setInfo] = useState<any>(null);
  const [err, setErr] = useState("");
  const [state, setState] = useState<"idle" | "recording" | "done" | "working" | "saved">("idle");
  const [url, setUrl] = useState(""); const [seconds, setSeconds] = useState(0);
  const [result, setResult] = useState<any>(null);
  const [written, setWritten] = useState("");
  const blobRef = useRef<Blob | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]); const timer = useRef<any>(null);

  useEffect(() => {
    publicLinkInfo(token).then(setInfo)
      .catch((e: any) => setErr(e?.message || "This link is not valid anymore."));
  }, [token]);

  async function start() {
    try {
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
    } catch { setErr("Microphone permission is needed — please allow it and tap again."); }
  }
  function stop() { clearInterval(timer.current); recRef.current?.stop(); }

  async function send() {
    if (!blobRef.current) return;
    setState("working");
    try { setResult(await publicLinkRecord(token, blobRef.current)); setState("saved"); }
    catch (e: any) { setErr(e?.message || "Could not send — please check your connection and try again."); setState("done"); }
  }
  async function sendWritten() {
    setState("working");
    try { setResult(await publicLinkAnswer(token, written)); setState("saved"); }
    catch (e: any) { setErr(e?.message || "Could not save."); setState("idle"); }
  }

  if (err && !info) return (
    <main><div className="promptcard"><p style={{ fontSize: 22 }}>🙏 {err}</p>
      <p style={{ color: "var(--muted)" }}>Ask your family to send a fresh Yaadein link.</p></div></main>);
  if (!info) return <main><div className="promptcard"><p>Loading your question…</p></div></main>;

  return (
    <main>
      <div className="promptcard">
        <div className="badge">Namaste {info.storyteller_name} 🙏 · no password needed</div>
        {info.photo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`${API_BASE}${info.photo_url}`} alt="A family photo"
               style={{ maxWidth: "100%", borderRadius: 14, margin: "16px 0" }} />)}
        <p className="q">{info.question}</p>
        {err && <p style={{ color: "#a11" }}>{err}</p>}

        {state === "idle" && <>
          <button className="recbtn" onClick={start} aria-label="Start recording">🎙️</button>
          <p style={{ fontSize: 19 }}>Tap the big button and just speak — 2 to 5 minutes is perfect.</p>
          <details style={{ marginTop: 22, textAlign: "left" }}>
            <summary style={{ cursor: "pointer", color: "var(--muted)" }}>Prefer to write instead?</summary>
            <textarea rows={5} value={written} onChange={e => setWritten(e.target.value)}
              placeholder="Write your story here…"
              style={{ width: "100%", fontFamily: "inherit", fontSize: 17, padding: 12,
                       border: "1px solid var(--line)", borderRadius: 10, margin: "10px 0" }} />
            <button className="btn secondary" disabled={written.trim().length < 3} onClick={sendWritten}>
              Send my written story</button>
          </details></>}
        {state === "recording" && <>
          <div className="wave on">{Array.from({ length: 28 }).map((_, i) =>
            <span key={i} style={{ animationDelay: `${(i % 7) * 0.12}s` }} />)}</div>
          <button className="recbtn recording" onClick={stop} aria-label="Stop recording">⏹</button>
          <p style={{ fontSize: 19 }}>Recording… {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} — tap to finish</p></>}
        {state === "done" && <>
          <p style={{ fontSize: 19 }}>Listen back, then send it to your family book:</p>
          <audio controls src={url} style={{ width: "100%", margin: "14px 0" }} />
          <button className="btn" onClick={send}>💌 Send my story</button>{" "}
          <button className="btn secondary" onClick={() => { setState("idle"); setUrl(""); }}>Record again</button></>}
        {state === "working" && <p style={{ fontSize: 20 }}>Sending your story… 📖</p>}
        {state === "saved" && <>
          <p style={{ fontSize: 24 }}>🙏 Dhanyavaad, {info.storyteller_name}!</p>
          <p style={{ fontSize: 19 }}>{result?.message ||
            `Your story is saved as the chapter “${result?.chapter?.title}”.`}</p>
          <p style={{ color: "var(--muted)" }}>Your family can now read and listen to it in your Yaadein book.</p></>}
      </div>
    </main>
  );
}
