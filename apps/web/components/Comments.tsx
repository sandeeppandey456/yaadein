"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getComments, addComment, isLoggedIn } from "@/lib/api";

/** Family comments under a chapter. Demo chapters show a hint instead. */
export default function Comments({ chapterId }: { chapterId: string }) {
  const [rows, setRows] = useState<any[]>([]);
  const [body, setBody] = useState(""); const [err, setErr] = useState("");
  const demo = chapterId.startsWith("demo");
  useEffect(() => {
    if (!demo && isLoggedIn()) getComments(chapterId).then(setRows).catch(() => {});
  }, [chapterId, demo]);
  if (demo || !isLoggedIn())
    return <div className="promptcard" style={{ textAlign: "left" }}>
      <h3 style={{ fontWeight: "normal" }}>💬 Family comments</h3>
      <p style={{ color: "var(--muted)" }}>Invite family and they can read, listen and leave
        comments like “I remember that day!” under every chapter.{" "}
        <Link href="/login" style={{ color: "var(--accent)" }}>Log in</Link> to join in.</p></div>;
  async function submit() {
    try { const c = await addComment(chapterId, body); setRows([...rows, c]); setBody(""); }
    catch (e: any) { setErr(e?.message || "Could not post comment"); }
  }
  return (
    <div className="promptcard" style={{ textAlign: "left" }}>
      <h3 style={{ fontWeight: "normal" }}>💬 Family comments</h3>
      {rows.length === 0 && <p style={{ color: "var(--muted)" }}>No comments yet — be the first.</p>}
      {rows.map(c => <p key={c.id}><b>{c.author_name}:</b> {c.body}</p>)}
      <input value={body} onChange={e => setBody(e.target.value)} placeholder="Write a comment…" />
      {err && <p style={{ color: "#a11" }}>{err}</p>}
      <button className="btn" disabled={!body.trim()} onClick={submit}>Post comment</button>
    </div>
  );
}
