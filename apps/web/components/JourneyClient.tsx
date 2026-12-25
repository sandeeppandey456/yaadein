"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { STAGES, LANGUAGES, promptQuestion } from "@/lib/demo";
import { isLoggedIn, getPrompts, getStorytellers, getJourneyProgress } from "@/lib/api";

/** Journey with REAL answered state when logged in: every question shows
 *  Answered / Not yet, with Add answer + Update answer actions per question.
 *  Logged out: clearly-labelled sample journey. */
export default function JourneyClient({ lang }: { lang: string }) {
  const [prompts, setPrompts] = useState<any[]>([]);
  const [progress, setProgress] = useState<Record<string, any> | null>(null);
  const [state, setState] = useState<"loading" | "live" | "demo" | "error">("loading");
  const [summary, setSummary] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const ps = await getPrompts(lang);
        setPrompts(ps);
        if (!isLoggedIn()) { setState("demo"); return; }
        const sts = await getStorytellers();
        if (!sts?.length) { setProgress({}); setState("live"); return; }
        // Merge progress across all storytellers (first chapter wins).
        const merged: Record<string, any> = {};
        let answered = 0, total = 0;
        for (const st of sts) {
          const j = await getJourneyProgress(st.id).catch(() => null);
          if (!j) continue;
          total = Math.max(total, j.total);
          for (const [pid, v] of Object.entries<any>(j.progress)) {
            if (v.answered && !merged[pid]?.answered) merged[pid] = v;
            else if (!merged[pid]) merged[pid] = v;
          }
        }
        answered = Object.values(merged).filter((v: any) => v.answered).length;
        setProgress(merged);
        setSummary(`${answered} of ${total || ps.length} questions answered`);
        setState("live");
      } catch { setState(isLoggedIn() ? "error" : "demo"); }
    })();
  }, [lang]);

  return (
    <main>
      <h2 className="section">Your story journey</h2>
      <p className="sub">
        {state === "live"
          ? <>Pick a question, answer by voice or writing — and add or update your answer any time. {summary && <strong>{summary}.</strong>}</>
          : state === "demo"
            ? <>Sample journey — <Link href="/login?next=/journey" style={{ color: "var(--accent)" }}>log in</Link> to see your own answered questions and add to them.</>
            : "Pick a stage, answer one question by voice, and a chapter is born."}
      </p>
      <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 18 }}>
        {LANGUAGES.map(l => (
          <Link key={l.code} href={`/journey?lang=${l.code}`}
            className={`btn ${lang === l.code ? "" : "secondary"}`}
            style={{ padding: "8px 18px", fontSize: 15 }}>{l.label}</Link>
        ))}
      </div>
      {state === "loading" && <p className="sub" style={{ marginTop: 30 }}>Loading your journey…</p>}
      {state === "error" && <p className="sub" style={{ marginTop: 30 }}>
        We couldn&apos;t load your progress — your stories are safe. Please refresh.</p>}
      {STAGES.map(s => {
        const qs = prompts.filter((p: any) => p.stage === s.key);
        if (!qs.length) return null;
        const done = qs.filter((p: any) => progress?.[p.id]?.answered).length;
        return (
          <section key={s.key}>
            <h3 style={{ fontSize: 26, fontWeight: "normal", marginTop: 44 }}>
              {s.icon} {s.label} <small style={{ color: "var(--muted)" }}>{s.hindi}</small>
              {state === "live" && <small style={{ color: "var(--muted)" }}> · {done}/{qs.length} answered</small>}
            </h3>
            <div className="grid">
              {qs.map((p: any) => {
                const q = promptQuestion(p, lang);
                const prog = progress?.[p.id];
                const answered = state === "live" && prog?.answered;
                const recordHref = `/record?prompt=${encodeURIComponent(q)}&hi=${encodeURIComponent(p.question_hi || "")}&prompt_id=${encodeURIComponent(p.id)}`;
                return (
                  <div key={p.id} className="card">
                    <p style={{ color: "var(--ink)", fontSize: 18 }}>{q}</p>
                    {lang !== "en" && <p style={{ marginTop: 8 }}>{p.question_en}</p>}
                    {state === "live" && (
                      <p style={{ marginTop: 10 }}>
                        {answered
                          ? <span style={{ color: "var(--accent)" }}>✅ Answered
                              {prog.answers_count > 1 ? ` · ${prog.answers_count} recordings` : ""}
                              {prog.chapter_title ? <> — “{prog.chapter_title}”</> : null}</span>
                          : <span style={{ color: "var(--muted)" }}>○ Not answered yet</span>}
                      </p>)}
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                      {answered ? (<>
                        <Link href={`/chapter/${prog.chapter_id}`} className="btn" style={{ padding: "8px 16px", fontSize: 15 }}>
                          📖 Read chapter</Link>
                        <Link href={`${recordHref}&chapter_id=${encodeURIComponent(prog.chapter_id)}&mode=add`}
                          className="btn secondary" style={{ padding: "8px 16px", fontSize: 15 }}>
                          ➕ Add answer</Link>
                        <Link href={`/chapter/${prog.chapter_id}#update`}
                          className="btn secondary" style={{ padding: "8px 16px", fontSize: 15 }}>
                          ✏️ Update answer</Link>
                        <Link href={`/chapter/${prog.chapter_id}#answers`}
                          className="btn secondary" style={{ padding: "8px 16px", fontSize: 15 }}>
                          🎧 Listen / transcript</Link>
                      </>) : (
                        <Link href={recordHref} className="btn" style={{ padding: "8px 16px", fontSize: 15 }}>
                          🎙️ {state === "live" ? "Answer this question" : "Record an answer"}</Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </main>
  );
}
