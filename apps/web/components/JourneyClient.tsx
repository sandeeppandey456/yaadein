"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { STAGES, LANGUAGES, promptQuestion } from "@/lib/demo";
import {
  isLoggedIn, getPrompts, getCustomPrompts, createCustomPrompt, updateCustomPrompt,
  deleteCustomPrompt, getStorytellers, getJourneyProgress,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";

type FilterKey = "all" | "todo" | "done";
type Notice = { kind: "ok" | "err"; text: string } | null;

/** Journey with REAL answered state when logged in: every guided question
 *  shows Answered / Not yet, with Record / Add / Update / Listen actions.
 *  Questions are grouped into nine life sections, with 8 built-in prompts
 *  per section plus each account's own custom questions. Logged out shows a
 *  clearly-labelled sample journey with 4 prompts per section and a login
 *  prompt for saving custom questions. */
export default function JourneyClient({ lang }: { lang: string }) {
  const { user, loading: authLoading } = useAuth();
  const [prompts, setPrompts] = useState<any[]>([]);
  const [progress, setProgress] = useState<Record<string, any>>({});
  const [state, setState] = useState<"loading" | "live" | "demo" | "error">("loading");
  const [reloadKey, setReloadKey] = useState(0);
  const [activeStage, setActiveStage] = useState<string>("all");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState("");

  const [composerOpen, setComposerOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState({ stage: "childhood", question: "", question_hi: "" });
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const composerRef = useRef<HTMLDivElement>(null);

  const loggedIn = Boolean(user) && isLoggedIn();

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    (async () => {
      setState("loading");
      try {
        const builtIn = await getPrompts(lang);
        let custom: any[] = [];
        if (isLoggedIn()) {
          custom = await getCustomPrompts(lang).catch(() => []);
        }
        if (cancelled) return;
        setPrompts([...builtIn, ...custom]);
        if (!isLoggedIn()) {
          setProgress({});
          setState("demo");
          return;
        }
        const sts = await getStorytellers();
        if (cancelled) return;
        if (!sts?.length) {
          setProgress({});
          setState("live");
          return;
        }
        const merged: Record<string, any> = {};
        for (const st of sts) {
          const j = await getJourneyProgress(st.id).catch(() => null);
          if (cancelled) return;
          if (!j) continue;
          for (const [pid, v] of Object.entries<any>(j.progress || {})) {
            if (v.answered && !merged[pid]?.answered) merged[pid] = v;
            else if (!merged[pid]) merged[pid] = v;
          }
        }
        setProgress(merged);
        setState("live");
      } catch {
        if (!cancelled) setState(isLoggedIn() ? "error" : "demo");
      }
    })();
    return () => { cancelled = true; };
  }, [lang, authLoading, user?.id, reloadKey]);

  const stageStats = useMemo(() => {
    const out: Record<string, { total: number; done: number; prompts: any[] }> = {};
    for (const s of STAGES) {
      const rows = prompts.filter((p: any) => p.stage === s.key);
      out[s.key] = {
        total: rows.length,
        done: rows.filter((p: any) => progress?.[p.id]?.answered).length,
        prompts: rows,
      };
    }
    return out;
  }, [prompts, progress]);

  const totalCount = prompts.length;
  const answeredCount = prompts.filter((p: any) => progress?.[p.id]?.answered).length;
  const pct = totalCount ? Math.round((answeredCount / totalCount) * 100) : 0;

  const visibleRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return STAGES.map(s => {
      const all = stageStats[s.key]?.prompts || [];
      const qs = all.filter((p: any) => {
        const done = Boolean(progress?.[p.id]?.answered);
        if (filter === "done" && !done) return false;
        if (filter === "todo" && (state === "live" ? done : false)) return false;
        if (needle) {
          const hay = `${p.question_en || ""} ${p.question_hi || ""} ${p.question || ""}`.toLowerCase();
          if (!hay.includes(needle)) return false;
        }
        return true;
      });
      return { stage: s, all, qs };
    }).filter(row => (activeStage === "all" || row.stage.key === activeStage) && row.qs.length);
  }, [stageStats, progress, filter, query, activeStage, state]);

  const openAdd = useCallback((stage?: string) => {
    setEditing(null);
    setFormErr("");
    const chosen = stage || (activeStage !== "all" ? activeStage : "childhood");
    setForm({ stage: chosen, question: "", question_hi: "" });
    setComposerOpen(true);
    setNotice(null);
    window.setTimeout(() => composerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 40);
  }, [activeStage]);

  const openEdit = useCallback((p: any) => {
    setEditing(p);
    setFormErr("");
    setForm({ stage: p.stage, question: p.question_en || "", question_hi: p.question_hi || "" });
    setComposerOpen(true);
    setNotice(null);
    window.setTimeout(() => composerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 40);
  }, []);

  async function submitQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!loggedIn) return;
    const question = form.question.trim();
    if (question.length < 3) {
      setFormErr("Please write a question of at least 3 characters.");
      return;
    }
    setSaving(true);
    setFormErr("");
    try {
      if (editing) {
        const updated = await updateCustomPrompt(editing.id, {
          question, stage: form.stage, question_hi: form.question_hi.trim(), language: lang,
        });
        setPrompts(prev => prev.map((p: any) => (p.id === updated.id ? updated : p)));
        setNotice({ kind: "ok", text: "Your question was updated." });
      } else {
        const created = await createCustomPrompt({
          question, stage: form.stage, question_hi: form.question_hi.trim(), language: lang,
        });
        setPrompts(prev => (prev.some((p: any) => p.id === created.id) ? prev : [...prev, created]));
        setNotice({ kind: "ok", text: "Your question is ready — record an answer whenever you like." });
      }
      setActiveStage(form.stage);
      setFilter("all");
      setQuery("");
      setComposerOpen(false);
      setEditing(null);
    } catch (err: any) {
      setFormErr(err?.message || "Could not save your question. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function removeQuestion(p: any) {
    if (!loggedIn || busyId) return;
    if (!window.confirm(`Delete your question “${p.question_en}”?`)) return;
    setBusyId(p.id);
    setNotice(null);
    try {
      await deleteCustomPrompt(p.id);
      setPrompts(prev => prev.filter((x: any) => x.id !== p.id));
      setNotice({ kind: "ok", text: "Your question was removed." });
    } catch (err: any) {
      setNotice({ kind: "err", text: err?.message || "Could not delete that question." });
    } finally {
      setBusyId(null);
    }
  }

  function resetFilters() {
    setActiveStage("all"); setFilter("all"); setQuery("");
  }

  return (
    <main className="journey-page">
      <section className="journey-hero">
        <div className="journey-hero-copy">
          <span className="eyebrow">Your life, one memory at a time</span>
          <h1>Your story journey</h1>
          <p>
            Browse gentle questions by chapter of life, or add a question of your own.
            Answer by voice or writing — every answer becomes a chapter in your keepsake book.
          </p>
          <div className="journey-hero-actions">
            {loggedIn ? (
              <>
                <button type="button" className="btn" onClick={() => openAdd()}>+ Add your own question</button>
                <Link href="/record" className="btn secondary">Record a story</Link>
              </>
            ) : (
              <>
                <Link href="/login?next=/journey" className="btn">Log in to track your journey</Link>
                <Link href="/book" className="btn secondary">Read a sample book</Link>
              </>
            )}
          </div>
        </div>

        {state === "live" ? (
          <div className="journey-progress-card" aria-label="Journey progress">
            <div className="journey-ring" style={{
              background: `conic-gradient(var(--accent) ${pct * 3.6}deg, var(--line) 0deg)`,
            }}>
              <div className="journey-ring-inner"><strong>{answeredCount}</strong><small>of {totalCount}</small></div>
            </div>
            <div className="journey-progress-copy">
              <span className="badge">Your progress</span>
              <strong>{pct}% of your journey told</strong>
              <p>{answeredCount === 0
                ? "Pick any question below to begin — there is no right order."
                : answeredCount === totalCount
                  ? "Every guided question has an answer. Read your book to see the whole story."
                  : "Keep going at your own pace. You can add or update any answer later."}</p>
              <div className="progress-track"><span style={{ width: `${pct}%` }} /></div>
            </div>
          </div>
        ) : state === "demo" ? (
          <div className="journey-progress-card demo">
            <div className="journey-demo-icon" aria-hidden="true">📖</div>
            <div className="journey-progress-copy">
              <span className="badge">Sample journey</span>
              <strong>Explore the questions first</strong>
              <p>Log in free to track answered questions, save your own questions, and record your stories.</p>
              <Link href="/login?next=/journey" className="btn small">Log in or create an account</Link>
            </div>
          </div>
        ) : null}
      </section>

      <div className="journey-langs" aria-label="Question language">
        {LANGUAGES.map(l => (
          <Link key={l.code} href={`/journey?lang=${l.code}`}
            className={`lang-pill ${lang === l.code ? "active" : ""}`}
            aria-current={lang === l.code ? "true" : undefined}>
            {l.label}
          </Link>
        ))}
      </div>

      {notice && (
        <div className={`journey-notice ${notice.kind}`} role="status">
          <span>{notice.text}</span>
          <button type="button" className="linkbtn" onClick={() => setNotice(null)} aria-label="Dismiss message">✕</button>
        </div>
      )}

      {composerOpen && (
        <div ref={composerRef} className="journey-composer">
          {!loggedIn ? (
            <>
              <h2>Save your own questions</h2>
              <p>Log in free to add your own questions to any section of your journey — they stay private to your account.</p>
              <div className="journey-composer-actions">
                <Link href={`/login?next=/journey?lang=${lang}`} className="btn small">Log in to add a question</Link>
                <button type="button" className="btn ghost small" onClick={() => setComposerOpen(false)}>Cancel</button>
              </div>
            </>
          ) : (
            <form onSubmit={submitQuestion}>
              <div className="journey-composer-head">
                <div>
                  <span className="badge">Your question</span>
                  <h2>{editing ? "Edit your question" : "Add your own question"}</h2>
                </div>
                <button type="button" className="linkbtn close" onClick={() => { setComposerOpen(false); setEditing(null); }}
                  aria-label="Close question form">✕</button>
              </div>
              <div className="journey-composer-grid">
                <div>
                  <label htmlFor="custom-stage">Section</label>
                  <select id="custom-stage" value={form.stage}
                    onChange={e => setForm(f => ({ ...f, stage: e.target.value }))}>
                    {STAGES.map(s => <option key={s.key} value={s.key}>{s.icon} {s.label}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="custom-hi">Hindi version <span className="optional">(optional)</span></label>
                  <input id="custom-hi" value={form.question_hi} maxLength={1000}
                    onChange={e => setForm(f => ({ ...f, question_hi: e.target.value }))}
                    placeholder="हिंदी में भी लिखें…" />
                </div>
              </div>
              <label htmlFor="custom-question">Question</label>
              <textarea id="custom-question" rows={3} value={form.question} maxLength={1000}
                onChange={e => setForm(f => ({ ...f, question: e.target.value }))}
                placeholder="e.g. What did our family do every Sunday morning when I was little?" />
              <p className="journey-form-hint">Ask about a memory, a person, a place, or a moment you always wanted to remember.</p>
              {formErr && <p className="journey-form-err">{formErr}</p>}
              <div className="journey-composer-actions">
                <button type="submit" className="btn small" disabled={saving || form.question.trim().length < 3}>
                  {saving ? "Saving…" : editing ? "Save changes" : "Add question"}
                </button>
                <button type="button" className="btn ghost small"
                  onClick={() => { setComposerOpen(false); setEditing(null); }}>Cancel</button>
              </div>
            </form>
          )}
        </div>
      )}

      {state === "loading" && (
        <div className="journey-loading" role="status">
          <span className="spinner" aria-hidden="true" />
          <p>Loading your journey…</p>
        </div>
      )}

      {state === "error" && (
        <div className="journey-empty">
          <div className="journey-empty-icon" aria-hidden="true">☁️</div>
          <h2>We could not load your journey right now</h2>
          <p>Your stories are safe. Check your connection and try again.</p>
          <button type="button" className="btn small" onClick={() => setReloadKey(k => k + 1)}>Try again</button>
        </div>
      )}

      {state !== "loading" && state !== "error" && (
        <>
          <div className="journey-stage-nav" role="tablist" aria-label="Journey sections">
            <button type="button" role="tab" aria-selected={activeStage === "all"}
              className={`stage-chip ${activeStage === "all" ? "active" : ""}`}
              onClick={() => setActiveStage("all")}>
              <span className="stage-chip-icon">✦</span>
              <span className="stage-chip-label">All stages</span>
              <small>{state === "live" ? `${answeredCount}/${totalCount}` : totalCount}</small>
            </button>
            {STAGES.map(s => {
              const st = stageStats[s.key];
              if (!st?.total) return null;
              return (
                <button key={s.key} type="button" role="tab" aria-selected={activeStage === s.key}
                  className={`stage-chip ${activeStage === s.key ? "active" : ""}`}
                  onClick={() => setActiveStage(s.key)}>
                  <span className="stage-chip-icon" aria-hidden="true">{s.icon}</span>
                  <span className="stage-chip-label">{s.label}</span>
                  <small>{state === "live" ? `${st.done}/${st.total}` : st.total}</small>
                </button>
              );
            })}
          </div>

          <div className="journey-toolbar">
            <div className="journey-filters" role="group" aria-label="Filter questions">
              {([["all", "All questions"], ["todo", "To answer"], ["done", "Answered"]] as [FilterKey, string][]).map(([key, label]) => (
                <button key={key} type="button"
                  className={`filter-pill ${filter === key ? "active" : ""}`}
                  onClick={() => setFilter(key)}>
                  {label}
                  {key === "done" && state === "live" ? ` (${answeredCount})` : ""}
                  {key === "todo" && state === "live" ? ` (${totalCount - answeredCount})` : ""}
                </button>
              ))}
            </div>
            <label className="journey-search">
              <span className="sr-only">Search questions</span>
              <span aria-hidden="true">⌕</span>
              <input type="search" value={query} onChange={e => setQuery(e.target.value)}
                placeholder="Search questions…" />
            </label>
          </div>

          {visibleRows.length === 0 ? (
            <div className="journey-empty">
              <div className="journey-empty-icon" aria-hidden="true">🔎</div>
              <h2>{query || filter !== "all" ? "No questions match these filters" : "No questions in this section yet"}</h2>
              <p>{query || filter !== "all"
                ? "Try a different search or clear the filters."
                : "Add your own question to start this section."}</p>
              {query || filter !== "all" ? (
                <button type="button" className="btn small" onClick={resetFilters}>Clear filters</button>
              ) : loggedIn ? (
                <button type="button" className="btn small" onClick={() => openAdd(activeStage !== "all" ? activeStage : undefined)}>
                  + Add a question
                </button>
              ) : null}
            </div>
          ) : visibleRows.map(({ stage: s, all, qs }) => {
            const done = stageStats[s.key]?.done || 0;
            const stagePct = all.length ? Math.round((done / all.length) * 100) : 0;
            return (
              <section key={s.key} className="journey-stage-panel" id={`stage-${s.key}`}>
                <div className="journey-stage-head">
                  <div className="journey-stage-title">
                    <span className="journey-stage-icon" aria-hidden="true">{s.icon}</span>
                    <div>
                      <h2>{s.label} <small>{s.hindi}</small></h2>
                      <p>{stageBlurb(s.key)}</p>
                    </div>
                  </div>
                  <div className="journey-stage-meta">
                    {state === "live" && <span className="journey-count">{done} of {all.length} answered</span>}
                    <button type="button" className="journey-add-inline" onClick={() => openAdd(s.key)}>
                      + Add a question
                    </button>
                  </div>
                </div>
                {state === "live" && (
                  <div className="progress-track thin" aria-hidden="true">
                    <span style={{ width: `${stagePct}%` }} />
                  </div>
                )}
                <div className="journey-q-grid">
                  {qs.map((p: any) => {
                    const q = promptQuestion(p, lang);
                    const prog = progress?.[p.id];
                    const answered = state === "live" && Boolean(prog?.answered);
                    const recordHref = `/record?prompt=${encodeURIComponent(q)}&hi=${encodeURIComponent(p.question_hi || "")}&prompt_id=${encodeURIComponent(p.id)}`;
                    return (
                      <article key={p.id} className={`journey-qcard ${answered ? "is-answered" : ""} ${p.is_custom ? "is-custom" : ""}`}>
                        <div className="journey-qcard-top">
                          <div className="journey-qbadges">
                            {p.is_custom && <span className="badge custom-badge">Your question</span>}
                            {state === "live" && (
                              <span className={`status-pill ${answered ? "done" : "todo"}`}>
                                {answered ? "✓ Answered" : "Not answered yet"}
                              </span>
                            )}
                          </div>
                          {p.is_custom && loggedIn && (
                            <div className="journey-qmanage">
                              <button type="button" className="icon-btn" title="Edit question"
                                onClick={() => openEdit(p)} aria-label={`Edit question: ${p.question_en}`}>✎</button>
                              <button type="button" className="icon-btn danger" title="Delete question"
                                disabled={busyId === p.id} onClick={() => removeQuestion(p)}
                                aria-label={`Delete question: ${p.question_en}`}>🗑</button>
                            </div>
                          )}
                        </div>
                        <p className="journey-qtext">{q}</p>
                        {lang !== "en" && p.question_en && p.question_en !== q && (
                          <p className="journey-qsub">{p.question_en}</p>
                        )}
                        {answered && (
                          <div className="journey-answer-note">
                            <span>{prog.answers_count > 1 ? `${prog.answers_count} recordings` : "1 recording"}</span>
                            {prog.chapter_title && <span className="chapter-ref">“{prog.chapter_title}”</span>}
                          </div>
                        )}
                        <div className="journey-qactions">
                          {answered ? (
                            <>
                              <Link className="btn small" href={`/chapter/${prog.chapter_id}`}>Read chapter</Link>
                              <Link className="btn secondary small"
                                href={`${recordHref}&chapter_id=${encodeURIComponent(prog.chapter_id)}&mode=add`}>+ Add answer</Link>
                              <Link className="btn ghost small" href={`/chapter/${prog.chapter_id}#update`}>Update answer</Link>
                              <Link className="btn ghost small" href={`/chapter/${prog.chapter_id}#answers`}>Listen / transcript</Link>
                            </>
                          ) : (
                            <Link className="btn small" href={recordHref}>
                              {state === "live" ? "Record answer" : "Try this question"}
                            </Link>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </>
      )}
    </main>
  );
}

function stageBlurb(key: string) {
  const blurbs: Record<string, string> = {
    childhood: "First memories, the home you knew, and the world before you grew up.",
    family: "The people who raised you, their habits, laughter, and quiet lessons.",
    school: "Classrooms, friendships, teachers, and the person you were becoming.",
    youth: "First freedoms, friendships, dreams, and the years of discovering yourself.",
    work: "First earnings, proud moments, mentors, and the work that shaped you.",
    love: "Care, companionship, and the relationships that changed how you see yourself.",
    struggles: "Hard seasons, the people who stood by you, and the strength you found.",
    turning_points: "Decisions and moments that split life into before and after.",
    wisdom: "What you know now, and what you hope your family will always remember.",
  };
  return blurbs[key] || "Memories from this chapter of your life.";
}
