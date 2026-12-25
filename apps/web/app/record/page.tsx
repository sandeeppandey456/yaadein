import Recorder from "@/components/Recorder";
import { DEMO_PROMPTS } from "@/lib/demo";

export default async function Record({ searchParams }: { searchParams: Promise<{ prompt?: string; hi?: string; prompt_id?: string; family_question_id?: string; chapter_id?: string }> }) {
  const sp = await searchParams;
  const fallback = DEMO_PROMPTS[0];
  return (
    <main>
      <h2 className="section">{sp.chapter_id ? "Add to your answer" : "Tell your story"}</h2>
      <Recorder question={sp.prompt || fallback.question_en} hindi={sp.hi || fallback.question_hi} promptId={sp.prompt_id} familyQuestionId={sp.family_question_id} chapterId={sp.chapter_id} />
    </main>
  );
}
