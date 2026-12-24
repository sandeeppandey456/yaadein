"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { ensureStoryteller, linkWhatsApp, whatsappStatus, sendWhatsAppQuestion } from "@/lib/api";

/** Link a storyteller's WhatsApp number and send them a guided question.
 *  Their text / voice-note reply becomes a chapter via the webhook. */
export default function WhatsAppSettings() {
  const { user } = useAuth();
  const [st, setSt] = useState<any>(null);
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<any>(null);
  const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(storyteller: any) {
    const s = await whatsappStatus(storyteller.id).catch(() => null);
    setStatus(s);
    if (s?.phone) setPhone("+" + s.phone);
  }
  useEffect(() => {
    if (!user) return;
    (async () => {
      try { const s = await ensureStoryteller(); setSt(s); await load(s); }
      catch (e: any) { setErr(e?.message || "Could not load WhatsApp settings"); }
    })();
  }, [user]);

  if (!user) return (
    <div className="promptcard" style={{ textAlign: "left" }}>
      <h3 style={{ fontWeight: "normal", fontSize: 24 }}>💬 WhatsApp questions</h3>
      <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
        Log in to send guided questions to your storyteller on WhatsApp — they reply
        with a voice note or text, and it becomes a book chapter automatically.</p>
      <Link className="btn" href="/login?next=/settings">Log in</Link>
    </div>);

  async function link() {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await linkWhatsApp(st.id, phone);
      setMsg(`✓ Linked +${r.phone} to ${st.display_name} (provider: ${r.provider}).`);
      await load(st);
    } catch (e: any) { setErr(e?.message || "Could not link number"); }
    finally { setBusy(false); }
  }
  async function send() {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await sendWhatsAppQuestion(st.id, phone || undefined);
      setMsg(r.status === "sent"
        ? `✓ Question sent on WhatsApp: “${r.question}”`
        : `Question ready (mock mode — no WhatsApp provider keys yet): “${r.question}”`);
      if (r.whatsapp_url) setMsg(m => m + " Use the button below to send it manually.");
      setStatus((s: any) => ({ ...(s || {}), lastWaUrl: r.whatsapp_url, linked: true, phone: r.phone }));
      await load(st);
    } catch (e: any) { setErr(e?.message || "Could not send question"); }
    finally { setBusy(false); }
  }

  return (
    <div className="promptcard" style={{ textAlign: "left" }}>
      <h3 style={{ fontWeight: "normal", fontSize: 24 }}>💬 WhatsApp questions</h3>
      <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
        Send {st?.display_name || "your storyteller"} a guided question on WhatsApp.
        They reply with a voice note 🎙️ or written answer, and Yaadein turns it into
        a chapter — then sends the next question.</p>
      <label>Storyteller's WhatsApp number (with country code)</label>
      <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 98765 43210" />
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
        <button className="btn secondary" disabled={busy || !st || phone.replace(/\D/g, "").length < 10}
                onClick={link}>Link number</button>
        <button className="btn" disabled={busy || !st || phone.replace(/\D/g, "").length < 10}
                onClick={send}>💬 Send next question</button>
        {status?.lastWaUrl && (
          <a className="btn" href={status.lastWaUrl} target="_blank" rel="noopener noreferrer"
             style={{ background: "#25d366", borderColor: "#1da851", color: "#fff" }}>
            Open in WhatsApp</a>)}
      </div>
      {msg && <p style={{ color: "var(--accent)", lineHeight: 1.6 }}>{msg}</p>}
      {err && <p style={{ color: "#a11" }}>{err}</p>}
      {status && (
        <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
          Status: {status.linked ? `linked (+${status.phone})` : "not linked"} ·
          provider: {status.provider}
          {status.awaiting_question && <> · awaiting answer to: “{status.awaiting_question}”</>}
          {status.last_answer_at && <> · last answer {new Date(status.last_answer_at).toLocaleString()}</>}
        </p>)}
    </div>
  );
}
