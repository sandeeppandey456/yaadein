import Link from "next/link";
import { STAGES, DEMO_CHAPTERS } from "@/lib/demo";

export default function Home() {
  return (
    <main>
      <section className="hero">
        <svg className="hero-art" viewBox="0 0 560 220" role="img" aria-label="An open book with a rising sun and a house by a railway line">
          <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f7d9a8"/><stop offset="1" stopColor="#faf3e7"/></linearGradient></defs>
          <rect width="560" height="220" rx="18" fill="url(#sky)"/>
          <circle cx="280" cy="92" r="40" fill="#e8943a" opacity=".9"/>
          <path d="M60 220 Q280 150 500 220 L500 220 L60 220Z" fill="#fffaf1" stroke="#d9c39a"/>
          <path d="M280 168 L280 220" stroke="#d9c39a"/>
          <path d="M110 196 Q190 176 258 190 M110 208 Q190 190 258 202 M302 190 Q370 176 450 196 M302 202 Q370 190 450 208" stroke="#c9b18a" fill="none" strokeWidth="3" strokeLinecap="round"/>
          <path d="M96 150 l26-22 26 22 v34 h-52Z" fill="#a65a24"/><path d="M88 152 l34-30 34 30" stroke="#7c3f16" strokeWidth="6" fill="none"/>
          <path d="M360 184 h150 M360 194 h150" stroke="#8a6d42" strokeWidth="4"/><path d="M380 178v22M420 178v22M460 178v22" stroke="#8a6d42" strokeWidth="4"/>
          <text x="280" y="46" textAnchor="middle" fontFamily="Georgia" fontSize="19" fill="#7c4a21" fontStyle="italic">“Even today, when I smell wood smoke, I am eight years old again…”</text>
        </svg>
        <span className="badge">For parents, grandparents — and you</span>
        <h1>Your life story,<br />told in <em>your own voice</em>.</h1>
        <p>Answer one gentle question at a time — about your childhood home, your first job,
           the day everything changed. Yaadein turns your spoken memories into a beautifully
           written book, chapter by chapter, that your family can read <em>and hear in your voice</em>.</p>
        <Link href="/record" className="btn">🎙️ Tell your first story</Link>{" "}
        <Link href="/book" className="btn secondary">Read a sample book</Link>
      </section>

      <div className="grid">
        <div className="card"><div className="icon">💬</div><h3>Guided questions</h3>
          <p>No blank page. Thoughtful prompts in English and Hindi draw out the moments that made you — the funny, the hard, the unforgettable.</p></div>
        <div className="card"><div className="icon">📖</div><h3>Publish-worthy chapters</h3>
          <p>Your spoken words are transcribed and gently edited into book chapters — your voice and truth preserved, the ums removed.</p></div>
        <div className="card"><div className="icon">🔊</div><h3>Listen in your voice</h3>
          <p>With your consent, Yaadein learns your voice so every chapter can be heard exactly as you would tell it — a gift for generations.</p></div>
      </div>

      <h2 className="section">A journey through a life</h2>
      <p className="sub">Nine stages, forty-five questions — one story at a time, at your pace.</p>
      <div className="stagegrid">
        {STAGES.map(s => (
          <Link key={s.key} href="/journey" className="stage">
            <div className="icon">{s.icon}</div><h3>{s.label}</h3><p>{s.hindi}</p>
          </Link>
        ))}
      </div>

      <h2 className="section">From the sample book</h2>
      <div className="toc">
        {DEMO_CHAPTERS.map((c, i) => (
          <Link key={c.id} href={`/chapter/${c.id}`}>
            <span>{i + 1}. {c.title}</span><small>{c.summary}</small>
          </Link>
        ))}
      </div>
    </main>
  );
}
