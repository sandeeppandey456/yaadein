"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { isLoggedIn, getNotifications, markNotificationsRead, ensureStoryteller, nextQuestion } from "@/lib/api";
import { hasPending } from "@/lib/pending";

/** "Rahul listened to your story" — reasons for the storyteller to record
 *  the next one, plus the real next question (family questions first). */
export default function Notifications() {
  const [notes, setNotes] = useState<any[]>([]);
  const [nextQ, setNextQ] = useState<any>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    hasPending().then(setPending).catch(() => {});
    if (!isLoggedIn()) return;
    getNotifications().then(setNotes).catch(() => {});
    ensureStoryteller().then(st => nextQuestion(st.id)).then(setNextQ).catch(() => {});
  }, []);
  const unread = notes.filter(n => !n.is_read);
  if (!notes.length && !nextQ && !pending) return null;
  return (
    <section style={{ margin: "26px 0" }}>
      {pending && !isLoggedIn() && (
        <div className="card" style={{ marginBottom: 14 }}>
          💾 You have a recording saved on this device.{" "}
          <Link href="/login?next=/dashboard" style={{ color: "var(--accent)" }}>Log in</Link>{" "}
          and we&apos;ll turn it into a chapter automatically.
        </div>)}
      {nextQ && !nextQ.complete && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div className="icon">🎙️</div>
          <h3>{nextQ.kind === "family" ? "A family question is waiting" : "Next question"}</h3>
          <p>“{nextQ.question}”</p>
          <p style={{ marginTop: 12 }}>
            <Link className="btn" href={`/record?prompt=${encodeURIComponent(nextQ.question)}${nextQ.id ? `&prompt_id=${nextQ.id}` : ""}${nextQ.family_question_id ? `&family_question_id=${nextQ.family_question_id}` : ""}`}>
              Record answer</Link>{" "}
            <Link className="btn secondary" href="/settings">💌 Send a no-login link instead</Link>
          </p>
        </div>)}
      {notes.length > 0 && (
        <div className="card">
          <h3>🔔 Family activity {unread.length > 0 && `(${unread.length} new)`}</h3>
          <ul style={{ lineHeight: 2, paddingLeft: 18 }}>
            {notes.slice(0, 8).map(n => (
              <li key={n.id} style={{ fontWeight: n.is_read ? "normal" : "bold" }}>
                {n.chapter_id
                  ? <Link href={`/chapter/${n.chapter_id}`} style={{ color: "inherit" }}>{n.message}</Link>
                  : n.message}
              </li>))}
          </ul>
          {unread.length > 0 && (
            <button className="btn secondary" style={{ padding: "6px 18px", fontSize: 14 }}
              onClick={async () => { await markNotificationsRead(); setNotes(notes.map(n => ({ ...n, is_read: true }))); }}>
              Mark all read</button>)}
        </div>)}
    </section>
  );
}
