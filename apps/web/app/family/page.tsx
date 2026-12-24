"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth";
import ShareButtons from "@/components/ShareButtons";
import { inviteShareText } from "@/lib/share";
import { ensureStoryteller, ensureBook, inviteFamily, getMembers, acceptInvite,
         invitePreview, getFamilyQuestions, askFamilyQuestion } from "@/lib/api";

function FamilyInner() {
  const { user } = useAuth();
  const token = useSearchParams().get("token");
  const [book, setBook] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [email, setEmail] = useState(""); const [role, setRole] = useState("viewer");
  const [inviteUrl, setInviteUrl] = useState(""); const [question, setQuestion] = useState("");
  const [msg, setMsg] = useState(""); const [err, setErr] = useState("");

  async function load(b: any) {
    setBook(b);
    setMembers(await getMembers(b.id).catch(() => []));
    setQuestions(await getFamilyQuestions(b.id).catch(() => []));
  }
  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        if (token) {
          const prev = await invitePreview(token).catch(() => null);
          const acc = await acceptInvite(token);
          setMsg(`Welcome to “${acc.book_title || prev?.book_title}” — you can now read, listen and comment.`);
          await load({ id: acc.book_id, title: acc.book_title, storyteller_id: acc.storyteller_id });
          return;
        }
        const st = await ensureStoryteller();
        await load(await ensureBook(st.id));
      } catch (e: any) { setErr(e?.message || "Could not load family sharing"); }
    })();
  }, [user, token]);

  if (!user) return (
    <main><h2 className="section">Family</h2>
      <p className="sub">{token ? "You've been invited to a Yaadein book! Log in or create an account to accept."
        : "Log in to invite family to read, listen, comment and suggest questions."}</p>
      <div style={{ textAlign: "center", marginTop: 24 }}>
        <Link className="btn" href={`/login?next=${encodeURIComponent("/family" + (token ? `?token=${token}` : ""))}`}>
          Log in / create account</Link></div></main>);

  async function invite() {
    try {
      const inv = await inviteFamily(book.id, email, role);
      setInviteUrl(inv.invite_url); setMsg(`Invite ready for ${email} — share this link:`);
      setMembers(await getMembers(book.id));
    } catch (e: any) { setErr(e?.message || "Invite failed"); }
  }
  async function ask() {
    try {
      await askFamilyQuestion(book.id, question); setQuestion("");
      setQuestions(await getFamilyQuestions(book.id));
    } catch (e: any) { setErr(e?.message || "Could not add question"); }
  }
  return (
    <main><h2 className="section">Family 👨‍👩‍👧</h2>
      <p className="sub">Relatives can listen, read, comment — and suggest the next question.</p>
      {msg && <p style={{ textAlign: "center", color: "var(--accent)" }}>{msg}</p>}
      {err && <p style={{ textAlign: "center", color: "#a11" }}>{err}</p>}
      <div className="promptcard" style={{ textAlign: "left" }}>
        <h3 style={{ fontWeight: "normal" }}>Invite someone{book ? ` to “${book.title}”` : ""}</h3>
        <label>Email</label>
        <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="beti@example.com" />
        <label>Role</label>
        <select value={role} onChange={e => setRole(e.target.value)}>
          <option value="viewer">Viewer — read, listen, comment</option>
          <option value="contributor">Contributor — also suggest questions</option>
        </select>
        <button className="btn" disabled={!book || !email} onClick={invite}>Create invite link</button>
        {inviteUrl && <p style={{ wordBreak: "break-all" }}><a href={inviteUrl} style={{ color: "var(--accent)" }}>{inviteUrl}</a>{" "}
          <button className="btn secondary" onClick={() => navigator.clipboard?.writeText(inviteUrl)}>Copy</button>{" "}
          <ShareButtons text={inviteShareText(inviteUrl, book?.title)} label="Send invite on WhatsApp" /></p>}
        <h3 style={{ fontWeight: "normal", marginTop: 30 }}>Members</h3>
        {members.map((m, i) => <p key={i}>{m.name || m.email} — {m.role} ({m.status})</p>)}
      </div>
      <div className="promptcard" style={{ textAlign: "left" }}>
        <h3 style={{ fontWeight: "normal" }}>Suggest a question for the storyteller</h3>
        <input value={question} onChange={e => setQuestion(e.target.value)}
               placeholder="Papa, tell us about your first bicycle…" />
        <button className="btn" disabled={!book || question.trim().length < 3} onClick={ask}>Add question</button>
        {questions.map(q => <p key={q.id}>“{q.question}” <small style={{ color: "var(--muted)" }}>— {q.asked_by} · {q.status}</small></p>)}
      </div>
    </main>
  );
}
export default function Family() { return <Suspense><FamilyInner /></Suspense>; }
