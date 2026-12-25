"use client";
import { useEffect, useState } from "react";
import { getChapterAnswers, answerAudioUrl, reactToChapter } from "@/lib/api";

/** "Your recorded answer(s)": listen to the original voice for every round,
 *  with the transcript for each recording expandable underneath. */
export default function ChapterAnswers({ chapterId }: { chapterId: string }) {
  const [data, setData] = useState<any>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    getChapterAnswers(chapterId).then(setData).catch(() => setErr("Couldn't load your recorded answers."));
  }, [chapterId]);

  async function play(recordingId: string) {
    setBusy(recordingId);
    try {
      const u = await answerAudioUrl(chapterId, recordingId);
      setUrls(prev => ({ ...prev, [recordingId]: u }));
      reactToChapter(chapterId, "listen").catch(() => {});
    } catch { setErr("That recording couldn't be loaded."); }
    finally { setBusy(""); }
  }

  if (err) return null;
  if (!data) return <section className="card" style={{ maxWidth: 760, margin: "30px auto" }}>
    <h3>🎙️ Your recorded answer</h3><p style={{ color: "var(--muted)" }}>Loading your recordings…</p></section>;

  const answers = data.answers || [];
  return (
    <section id="answers" className="card" style={{ maxWidth: 760, margin: "30px auto" }}>
      <h3>🎙️ Your recorded answer{answers.length > 1 ? "s" : ""}</h3>
      {data.question && <p style={{ color: "var(--muted)" }}>Question: {data.question}</p>}
      {answers.length === 0 && (
        <p style={{ color: "var(--muted)" }}>
          No voice recording for this chapter yet — it was written from text.
          {data.source_text && <> Your written answer is in “Update this chapter” below.</>}
        </p>)}
      {answers.map((a: any) => (
        <div key={a.recording_id} style={{ borderTop: "1px solid var(--line)", padding: "14px 0" }}>
          <p style={{ margin: "0 0 8px" }}>
            <strong>{a.is_original ? "Original answer" : `Added later · round ${a.round}`}</strong>
            {a.created_at && <span style={{ color: "var(--muted)" }}>
              {" "}· {new Date(a.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>}
          </p>
          {urls[a.recording_id]
            ? <audio controls autoPlay src={urls[a.recording_id]} style={{ width: "100%" }} />
            : <button className="btn" disabled={busy === a.recording_id} onClick={() => play(a.recording_id)}>
                {busy === a.recording_id ? "Loading…" : "▶️ Listen to my recording"}</button>}
          {a.transcript
            ? <details style={{ marginTop: 10 }}>
                <summary style={{ cursor: "pointer", color: "var(--accent)" }}>📝 See transcript</summary>
                <p style={{ whiteSpace: "pre-wrap", marginTop: 8 }}>{a.transcript}</p>
              </details>
            : <p style={{ color: "var(--muted)", marginTop: 8 }}>Transcript not available yet.</p>}
        </div>))}
    </section>
  );
}
