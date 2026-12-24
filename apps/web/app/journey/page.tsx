import Link from "next/link";
import { STAGES, LANGUAGES, promptQuestion } from "@/lib/demo";
import { getPrompts } from "@/lib/api";

export default async function Journey({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const lang = (await searchParams).lang || "en";
  const prompts = await getPrompts(lang);
  return (
    <main>
      <h2 className="section">Your story journey</h2>
      <p className="sub">Pick a stage, answer one question by voice, and a chapter is born.</p>
      <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 18 }}>
        {LANGUAGES.map(l => (
          <Link key={l.code} href={`/journey?lang=${l.code}`}
            className={`btn ${lang === l.code ? "" : "secondary"}`}
            style={{ padding: "8px 18px", fontSize: 15 }}>{l.label}</Link>
        ))}
      </div>
      {STAGES.map(s => {
        const qs = prompts.filter((p: any) => p.stage === s.key);
        if (!qs.length) return null;
        return (
          <section key={s.key}>
            <h3 style={{ fontSize: 26, fontWeight: "normal", marginTop: 44 }}>{s.icon} {s.label} <small style={{ color: "var(--muted)" }}>{s.hindi}</small></h3>
            <div className="grid">
              {qs.map((p: any) => {
                const q = promptQuestion(p, lang);
                return (
                  <Link key={p.id} href={`/record?prompt=${encodeURIComponent(q)}&hi=${encodeURIComponent(p.question_hi || "")}&prompt_id=${encodeURIComponent(p.id)}`} className="card">
                    <p style={{ color: "var(--ink)", fontSize: 18 }}>{q}</p>
                    {lang !== "en" && <p style={{ marginTop: 8 }}>{p.question_en}</p>}
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </main>
  );
}
