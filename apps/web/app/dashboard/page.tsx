"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { DEMO_CHAPTERS, STAGES } from "@/lib/demo";
import { isLoggedIn, getAllMyChapters, getStorytellers, nextQuestion, me } from "@/lib/api";
import Notifications from "@/components/Notifications";

export default function Dashboard() {
  const [chapters, setChapters] = useState<any[] | null>(null);
  const [nextQ, setNextQ] = useState<any>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState(false);
  const loggedIn = typeof window !== "undefined" && isLoggedIn();

  useEffect(() => {
    if (!isLoggedIn()) { setChapters(DEMO_CHAPTERS); return; }
    me().then(u => setName(u?.name || "")).catch(() => {});
    getAllMyChapters().then(setChapters).catch(() => { setChapters([]); setError(true); });
    getStorytellers()
      .then(sts => sts?.[0] && nextQuestion(sts[0].id))
      .then(q => q && setNextQ(q)).catch(() => {});
  }, []);

  const shown = chapters ?? [];
  const latest = shown[shown.length - 1];
  const qText = nextQ?.question_en || nextQ?.question ||
    "Tell me about the house you grew up in.";
  return (
    <main>
      <h2 className="section" style={{ textAlign: "left" }}>Namaste{name ? `, ${name.split(" ")[0]}` : ""} 🙏</h2>
      <p className="sub" style={{ textAlign: "left" }}>
        {chapters === null ? "Loading your book…"
          : loggedIn
            ? shown.length
              ? `Your book has ${shown.length} chapter${shown.length > 1 ? "s" : ""} so far — every story makes it richer.`
              : "Your book is waiting for its first chapter. One memory is all it takes to begin."
            : `Sample book — ${DEMO_CHAPTERS.length} demo chapters. Log in to see your own.`}
      </p>
      {error && <p style={{ color: "#a11" }}>We couldn&apos;t load your chapters just now — your stories are safe, please refresh.</p>}
      <Notifications />
      <div className="grid">
        <div className="card"><div className="icon">🎙️</div><h3>Next question</h3>
          <p>&ldquo;{qText}&rdquo;</p>
          <p style={{ marginTop: 14 }}><Link href={nextQ?.id ? `/record?prompt=${encodeURIComponent(qText)}&prompt_id=${encodeURIComponent(nextQ.id)}` : "/record"} className="btn">Record answer</Link></p></div>
        <div className="card"><div className="icon">📖</div><h3>Latest chapter</h3>
          <p>{latest ? latest.title : "No chapters yet — record your first story."}</p>
          <p style={{ marginTop: 14 }}>
            {latest
              ? <Link href={loggedIn ? `/chapter/${latest.id}` : "/book"} className="btn secondary">Read it</Link>
              : <Link href="/record" className="btn secondary">Start recording</Link>}
          </p></div>
        <div className="card"><div className="icon">👨‍👩‍👧</div><h3>Family</h3>
          <p>Invite family to listen, read, and add their own questions.</p>
          <p style={{ marginTop: 14 }}><Link href="/family" className="btn secondary">Invite family</Link></p></div>
      </div>
      {shown.length > 0 && <>
        <h3 style={{ fontSize: 24, fontWeight: "normal" }}>Your chapters{loggedIn ? "" : " (sample)"}</h3>
        <div className="grid">
          {shown.map(c => (
            <Link key={c.id} href={`/chapter/${c.id}`} className="card">
              <h3>{c.title}</h3><p>{c.summary}</p>
            </Link>))}
        </div>
      </>}
      <h3 style={{ fontSize: 24, fontWeight: "normal" }}>Journey progress</h3>
      <div className="stagegrid">
        {STAGES.map(s => {
          const done = shown.filter(c => c.stage === s.key).length;
          return <div key={s.key} className="stage"><div className="icon">{s.icon}</div>
            <h3>{s.label}</h3><p>{done ? `${done} chapter${done > 1 ? "s" : ""} ✓` : "Not started"}</p></div>;
        })}
      </div>
    </main>
  );
}
