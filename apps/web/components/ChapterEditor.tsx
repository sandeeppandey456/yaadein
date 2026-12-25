"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import ListenButton from "@/components/ListenButton";
import Comments from "@/components/Comments";
import ChapterExtras from "@/components/ChapterExtras";
import ChapterAnswers from "@/components/ChapterAnswers";
import ShareButtons from "@/components/ShareButtons";
import { chapterShareText } from "@/lib/share";
import { DEMO_CHAPTERS, STAGES } from "@/lib/demo";
import {
  isLoggedIn, getChapter, updateChapter, appendChapterAnswer,
  getChapterVersions, restoreChapterVersion,
} from "@/lib/api";

type Chapter = {
  id: string; title: string; summary?: string; stage?: string;
  body_markdown?: string; body?: string[]; source_text?: string; version?: number;
};
type Version = { version: number; title: string; instruction?: string; created_at?: string };

const paras = (c: Chapter) =>
  c.body ?? String(c.body_markdown || "").split("\n\n").filter(Boolean);

export default function ChapterEditor({ id }: { id: string }) {
  const isDemoId = id.startsWith("demo");
  const demo = DEMO_CHAPTERS.find(c => c.id === id) ?? DEMO_CHAPTERS[0];
  const [chapter, setChapter] = useState<Chapter>(demo as Chapter);
  const [loadState, setLoadState] = useState<"demo" | "loading" | "live" | "error">(
    isDemoId ? "demo" : "loading");
  const [live, setLive] = useState(false);
  const [answer, setAnswer] = useState("");
  const [instruction, setInstruction] = useState("");
  const [extra, setExtra] = useState("");
  const [versions, setVersions] = useState<Version[]>([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadVersions = async (cid: string) => {
    try { setVersions(await getChapterVersions(cid)); } catch { /* owner-only */ }
  };

  useEffect(() => {
    if (isDemoId) return;
    if (!isLoggedIn()) { setLoadState("error"); return; }
    getChapter(id)
      .then(c => { setChapter(c); setLive(true); setLoadState("live");
                   setAnswer(c.source_text || ""); loadVersions(c.id); })
      .catch(() => setLoadState("error"));  // never substitute a demo chapter
  }, [id, isDemoId]);

  const run = async (label: string, fn: () => Promise<Chapter>, done: string) => {
    setBusy(label); setErr(""); setMsg("");
    try {
      const c = await fn();
      setChapter(c); setAnswer(c.source_text || ""); setMsg(done);
      await loadVersions(c.id);
    } catch (e: any) {
      setErr(e?.message || "Something went wrong — please try again.");
    } finally { setBusy(""); }
  };

  const stage = STAGES.find(s => s.key === chapter.stage);
  const idx = DEMO_CHAPTERS.findIndex(c => c.id === demo.id);
  const next = loadState === "demo" ? DEMO_CHAPTERS[idx + 1] : undefined;

  if (loadState === "loading") return <main><p className="sub">Opening your chapter…</p></main>;
  if (loadState === "error") return (
    <main><div className="card" style={{ maxWidth: 640, margin: "40px auto", textAlign: "center" }}>
      <h3>We couldn&apos;t open this chapter</h3>
      <p>It may belong to another account, or the connection hiccuped. Your stories are safe.</p>
      <p style={{ marginTop: 14 }}><Link href="/dashboard" className="btn">← My chapters</Link>{" "}
      <Link href="/login" className="btn secondary">Log in</Link></p>
    </div></main>);
  return (
    <main>
      {loadState === "demo" && <p className="sub">📖 Sample chapter — log in to read your own.</p>}
      <article className="chapter">
        <div className="stage-label">
          {stage?.icon} {stage?.label}{live && chapter.version ? ` · Version ${chapter.version}` : ""}
        </div>
        <h1>{chapter.title}</h1>
        <ListenButton title={chapter.title} body={paras(chapter)} />
        {paras(chapter).map((p, i) => <p key={i}>{p}</p>)}
      </article>

      <div style={{ textAlign: "center", margin: "26px 0" }}>
        <ShareButtons text={chapterShareText(chapter.title, chapter.summary || "")} title={chapter.title} />
      </div>

      {live && <ChapterAnswers chapterId={chapter.id} />}

      <section id="update" className="card" style={{ maxWidth: 760, margin: "30px auto" }}>
        <h3>✏️ Add or update your answer</h3>
        {!live ? (
          <p>Chapters can be updated any time — edit the answer or add a detail and the
            chapter is rewritten in the storyteller&apos;s voice.{" "}
            <Link href="/login">Log in</Link> to edit your own chapters (this is a demo chapter).</p>
        ) : (
          <>
            <label>Your answer (edit it, then regenerate)</label>
            <textarea rows={6} value={answer} onChange={e => setAnswer(e.target.value)}
              style={{ width: "100%", fontFamily: "inherit", fontSize: 16, padding: 12,
                       border: "1px solid var(--line)", borderRadius: 10, margin: "6px 0 16px" }} />
            <label>Instruction for the editor (optional)</label>
            <input value={instruction} onChange={e => setInstruction(e.target.value)}
              placeholder='e.g. "add this detail", "make it shorter", "warmer tone"' />
            <button className="btn" disabled={Boolean(busy)}
              onClick={() => run("save",
                () => updateChapter(chapter.id, { edited_answer: answer, instruction: instruction || undefined }),
                "Chapter updated — narration will regenerate when you listen.")}>
              {busy === "save" ? "Rewriting chapter…" : "Save & regenerate chapter"}
            </button>

            <h3 style={{ marginTop: 30 }}>➕ Add more to this story</h3>
            <p style={{ color: "var(--muted)" }}>Missed a detail in the first or second go?
              Record another answer — it is woven into this chapter, and every
              recording stays listenable above with its transcript.</p>
            <p><Link href={`/record?chapter_id=${chapter.id}${(chapter as any).prompt_id ? `&prompt_id=${(chapter as any).prompt_id}` : ""}&prompt=${encodeURIComponent("Add more to: " + chapter.title)}`}
              className="btn">🎙️ Record an additional answer</Link></p>
            <label>…or write the additional answer</label>
            <textarea rows={4} value={extra} onChange={e => setExtra(e.target.value)}
              placeholder="Remembered something else? Add it here and it will be woven into the chapter."
              style={{ width: "100%", fontFamily: "inherit", fontSize: 16, padding: 12,
                       border: "1px solid var(--line)", borderRadius: 10, margin: "6px 0 16px" }} />
            <button className="btn secondary" disabled={Boolean(busy) || !extra.trim()}
              onClick={() => run("add", async () => {
                const c = await appendChapterAnswer(chapter.id, extra);
                setExtra(""); return c;
              }, "Added — the chapter now includes your new memory.")}>
              {busy === "add" ? "Weaving it in…" : "Add to chapter"}
            </button>

            {versions.length > 0 && (
              <>
                <h3 style={{ marginTop: 30 }}>🕘 Version history</h3>
                <ul style={{ lineHeight: 2, paddingLeft: 18 }}>
                  {versions.map(v => (
                    <li key={v.version}>
                      Version {v.version} — {v.title}
                      {v.instruction ? ` (${v.instruction})` : ""}
                      {v.version !== chapter.version && (
                        <>{" "}<button className="btn secondary" style={{ padding: "4px 14px", fontSize: 14 }}
                          disabled={Boolean(busy)}
                          onClick={() => run(`restore-${v.version}`,
                            () => restoreChapterVersion(chapter.id, v.version),
                            `Restored version ${v.version}.`)}>
                          {busy === `restore-${v.version}` ? "Restoring…" : "Restore"}
                        </button></>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
        {msg && <p style={{ color: "var(--accent)", marginTop: 14 }}>{msg}</p>}
        {err && <p style={{ color: "#a11", marginTop: 14 }}>{err}</p>}
      </section>

      {live && <ChapterExtras chapter={chapter} />}
      <Comments chapterId={chapter.id} />
      <div style={{ textAlign: "center" }}>
        <Link href="/book" className="btn secondary">← All chapters</Link>{" "}
        {next && <Link href={`/chapter/${next.id}`} className="btn">Next: {next.title} →</Link>}
      </div>
    </main>
  );
}
