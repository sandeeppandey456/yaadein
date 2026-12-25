"use client";
import { useEffect, useMemo, useState } from "react";
import { getAllMyChapters, isLoggedIn, photoObjectUrl } from "@/lib/api";
import Link from "next/link";
import { DEMO_CHAPTERS, STAGES } from "@/lib/demo";
import ListenButton from "./ListenButton";

/** Realistic keepsake-book reader: cover -> contents -> two-page spreads
 *  (single page on mobile), page-turn animation, running headers, page numbers. */
type Page = { kind: "cover" | "toc" | "title" | "body"; chapterIdx?: number; paras?: string[] };

function buildPages(chapters: any[]): Page[] {
  const pages: Page[] = [{ kind: "cover" }, { kind: "toc" }];
  chapters.forEach((c, i) => {
    pages.push({ kind: "title", chapterIdx: i });
    // ~2 paragraphs per page keeps the spread airy like a real memoir
    for (let j = 0; j < c.body.length; j += 2)
      pages.push({ kind: "body", chapterIdx: i, paras: c.body.slice(j, j + 2) });
  });
  return pages;
}

export default function BookSpread() {
  const loggedIn = typeof window !== "undefined" && isLoggedIn();
  const [chapters, setChapters] = useState<any[]>(loggedIn ? [] : DEMO_CHAPTERS);
  const [status, setStatus] = useState<"demo" | "loading" | "live" | "empty" | "error">(
    loggedIn ? "loading" : "demo");
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!isLoggedIn()) return;
    getAllMyChapters()
      .then(rows => {
        setChapters(rows);
        setStatus(rows.length ? "live" : "empty");
        rows.forEach((c: any) => {
          const ph = c.photos?.[0];
          if (ph) photoObjectUrl(ph.id)
            .then(u => setPhotoUrls(prev => ({ ...prev, [c.id]: u }))).catch(() => {});
        });
      })
      .catch(() => setStatus("error"));
  }, []);
  const pages = useMemo(() => buildPages(chapters), [chapters]);
  const [spread, setSpread] = useState(0); // index of left page
  const [flipping, setFlipping] = useState(false);
  const maxSpread = pages.length - (pages.length % 2 === 0 ? 2 : 1);

  function turn(dir: 1 | -1) {
    const next = Math.min(Math.max(spread + dir * 2, 0), maxSpread);
    if (next === spread) return;
    setFlipping(true);
    setTimeout(() => { setSpread(next); setFlipping(false); }, 280);
  }

  function renderPage(page: Page | undefined, pageNo: number, side: "left" | "right") {
    if (!page) return <div className={`bookpage ${side} blank`} />;
    if (page.kind === "cover") return (
      <div className={`bookpage ${side} cover`}>
        <div className="cover-ornament">❦</div>
        <h1>The House by<br />the Railway Line</h1>
        <p className="cover-sub">The life story of Papa</p>
        <p className="cover-yaadein">told in his own voice · Yaadein</p>
      </div>);
    if (page.kind === "toc") return (
      <div className={`bookpage ${side}`}>
        <div className="running">Contents</div>
        <h2 className="toc-title">Contents</h2>
        {chapters.map((c, i) => (
          <button key={c.id} className="toc-row" onClick={() => setSpread(2 + i * 3 - ((2 + i * 3) % 2))}>
            <span>{c.title}</span><span className="dots" /><span>{i * 3 + 1}</span>
          </button>))}
        <div className="pageno">{pageNo}</div>
      </div>);
    const c = chapters[page.chapterIdx!];
    const stage = STAGES.find(s => s.key === c.stage);
    if (page.kind === "title") return (
      <div className={`bookpage ${side} titlepage`}>
        <div className="running">{stage?.label}</div>
        <div className="chapterno">Chapter {page.chapterIdx! + 1}</div>
        <h2>{c.title}</h2>
        <div className="ornament">❦</div>
        <p className="epigraph">{c.summary}</p>
        {photoUrls[c.id] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrls[c.id]} alt="Family photo"
               style={{ maxWidth: "82%", maxHeight: 220, objectFit: "cover",
                        borderRadius: 8, margin: "10px auto", display: "block",
                        boxShadow: "0 4px 18px rgba(61,43,31,.25)" }} />)}
        <ListenButton title={c.title} body={c.body} />
        <div className="pageno">{pageNo}</div>
      </div>);
    return (
      <div className={`bookpage ${side}`}>
        <div className="running">{side === "left" ? "The House by the Railway Line" : c.title}</div>
        {page.paras!.map((p, i) => <p key={i} className={i === 0 ? "dropcap" : ""}>{p}</p>)}
        <div className="pageno">{pageNo}</div>
      </div>);
  }

  if (status === "loading") return <p className="sub">Opening your book…</p>;
  if (status === "empty") return (
    <div className="card" style={{ maxWidth: 640, margin: "30px auto", textAlign: "center" }}>
      <div className="icon">📖</div><h3>Your book is waiting for its first chapter</h3>
      <p>Record one memory and it will appear here as a real chapter.</p>
      <p style={{ marginTop: 14 }}><Link href="/record" className="btn">🎙️ Record your first story</Link></p>
    </div>);
  if (status === "error") return (
    <div className="card" style={{ maxWidth: 640, margin: "30px auto", textAlign: "center" }}>
      <h3>We couldn&apos;t load your chapters</h3>
      <p>Your stories are safe — this is a connection hiccup. Please refresh in a moment.</p>
    </div>);
  return (
    <div>
      {status === "demo" && <p className="sub">📖 Sample book — <Link href="/login">log in</Link> to see your own chapters.</p>}
      <div className={`book ${flipping ? "flipping" : ""}`}>
        {renderPage(pages[spread], spread + 1, "left")}
        <div className="spine" />
        {renderPage(pages[spread + 1], spread + 2, "right")}
      </div>
      <div className="booknav">
        <button className="btn secondary" onClick={() => turn(-1)} disabled={spread === 0}>← Previous pages</button>
        <span>Pages {spread + 1}–{Math.min(spread + 2, pages.length)} of {pages.length}</span>
        <button className="btn" onClick={() => turn(1)} disabled={spread >= maxSpread}>Turn the page →</button>
      </div>
    </div>
  );
}
