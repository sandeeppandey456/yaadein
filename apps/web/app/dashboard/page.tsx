import Link from "next/link";
import { DEMO_CHAPTERS, STAGES } from "@/lib/demo";
import Notifications from "@/components/Notifications";

export default function Dashboard() {
  return (
    <main>
      <h2 className="section" style={{ textAlign: "left" }}>Namaste, Sandeep 🙏</h2>
      <p className="sub" style={{ textAlign: "left" }}>Papa's book is {Math.round(DEMO_CHAPTERS.length / 45 * 100)}% complete — {DEMO_CHAPTERS.length} of 45 guided stories told.</p>
      <Notifications />
      <div className="grid">
        <div className="card"><div className="icon">🎙️</div><h3>Next question</h3>
          <p>"Tell me about your mother — not as a mother, but as a person."</p>
          <p style={{ marginTop: 14 }}><Link href="/record" className="btn">Record answer</Link></p></div>
        <div className="card"><div className="icon">📖</div><h3>Latest chapter</h3>
          <p>{DEMO_CHAPTERS[DEMO_CHAPTERS.length - 1].title}</p>
          <p style={{ marginTop: 14 }}><Link href="/book" className="btn secondary">Open book</Link></p></div>
        <div className="card"><div className="icon">👨‍👩‍👧</div><h3>Family</h3>
          <p>Invite family to listen, read, and add their own questions.</p>
          <p style={{ marginTop: 14 }}><Link href="/family" className="btn secondary">Invite family</Link></p></div>
      </div>
      <h3 style={{ fontSize: 24, fontWeight: "normal" }}>Journey progress</h3>
      <div className="stagegrid">
        {STAGES.map(s => {
          const done = DEMO_CHAPTERS.filter(c => c.stage === s.key).length;
          return <div key={s.key} className="stage"><div className="icon">{s.icon}</div>
            <h3>{s.label}</h3><p>{done ? `${done} chapter${done > 1 ? "s" : ""} ✓` : "Not started"}</p></div>;
        })}
      </div>
    </main>
  );
}
