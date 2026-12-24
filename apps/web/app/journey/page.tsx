import Link from "next/link";
import { STAGES } from "@/lib/demo";
import { getPrompts } from "@/lib/api";

export default async function Journey() {
  const prompts = await getPrompts();
  return (
    <main>
      <h2 className="section">Your story journey</h2>
      <p className="sub">Pick a stage, answer one question by voice, and a chapter is born.</p>
      {STAGES.map(s => {
        const qs = prompts.filter((p: any) => p.stage === s.key);
        if (!qs.length) return null;
        return (
          <section key={s.key}>
            <h3 style={{ fontSize: 26, fontWeight: "normal", marginTop: 44 }}>{s.icon} {s.label} <small style={{ color: "var(--muted)" }}>{s.hindi}</small></h3>
            <div className="grid">
              {qs.map((p: any) => (
                <Link key={p.id} href={`/record?prompt=${encodeURIComponent(p.question_en)}&hi=${encodeURIComponent(p.question_hi || "")}`} className="card">
                  <p style={{ color: "var(--ink)", fontSize: 18 }}>{p.question_en}</p>
                  {p.question_hi && <p style={{ marginTop: 8 }}>{p.question_hi}</p>}
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </main>
  );
}
