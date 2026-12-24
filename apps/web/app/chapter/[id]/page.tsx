import Link from "next/link";
import { DEMO_CHAPTERS, STAGES } from "@/lib/demo";
import ListenButton from "@/components/ListenButton";
import Comments from "@/components/Comments";
import ShareButtons from "@/components/ShareButtons";
import { chapterShareText } from "@/lib/share";

export default async function ChapterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const chapter = DEMO_CHAPTERS.find(c => c.id === id) ?? DEMO_CHAPTERS[0];
  const stage = STAGES.find(s => s.key === chapter.stage);
  const idx = DEMO_CHAPTERS.indexOf(chapter);
  const next = DEMO_CHAPTERS[idx + 1];
  return (
    <main>
      <article className="chapter">
        <div className="stage-label">{stage?.icon} {stage?.label} · Chapter {idx + 1}</div>
        <h1>{chapter.title}</h1>
        <ListenButton title={chapter.title} body={chapter.body} />
        {chapter.body.map((p, i) => <p key={i}>{p}</p>)}
      </article>
      <div style={{ textAlign: "center", margin: "26px 0" }}>
        <ShareButtons text={chapterShareText(chapter.title, chapter.summary)} title={chapter.title} />
      </div>
      <Comments chapterId={chapter.id} />
      <div style={{ textAlign: "center" }}>
        <Link href="/book" className="btn secondary">← All chapters</Link>{" "}
        {next && <Link href={`/chapter/${next.id}`} className="btn">Next: {next.title} →</Link>}
      </div>
    </main>
  );
}
