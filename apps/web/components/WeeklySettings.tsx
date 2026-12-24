"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { ensureStoryteller, getWeeklySettings, saveWeeklySettings, runWeeklyNow } from "@/lib/api";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Weekly prompt delivery settings: one gentle question a week. */
export default function WeeklySettings() {
  const { user } = useAuth();
  const [stId, setStId] = useState("");
  const [form, setForm] = useState<any>({ enabled: false, channel: "both", weekday: 6, email: "", phone: "", language: "en" });
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const st = await ensureStoryteller(); setStId(st.id);
        setForm(await getWeeklySettings(st.id));
      } catch { /* backend offline: keep defaults */ }
    })();
  }, [user]);
  if (!user) return (
    <div className="promptcard" style={{ textAlign: "left" }}>
      <h3 style={{ fontWeight: "normal", fontSize: 24 }}>💌 Weekly question</h3>
      <p style={{ color: "var(--muted)" }}>“One question every Sunday, Papa” — by email or WhatsApp.
        <Link href="/login?next=/settings" style={{ color: "var(--accent)" }}> Log in</Link> to switch it on.</p>
    </div>);
  const set = (k: string, v: any) => setForm({ ...form, [k]: v });
  async function save() {
    try { setForm(await saveWeeklySettings({ ...form, storyteller_id: stId })); setMsg("✓ Weekly question settings saved."); }
    catch (e: any) { setMsg(e?.message || "Could not save"); }
  }
  async function sendNow() {
    try {
      const r = await runWeeklyNow(stId);
      const d = r.results?.[0];
      setMsg(d?.deliveries ? `Sent: “${d.question}” (${d.deliveries.map((x: any) => `${x.channel}: ${x.status}`).join(", ")})`
                           : "Nothing to send right now.");
    } catch (e: any) { setMsg(e?.message || "Could not send"); }
  }
  return (
    <div className="promptcard" style={{ textAlign: "left" }}>
      <h3 style={{ fontWeight: "normal", fontSize: 24 }}>💌 Weekly question</h3>
      <label style={{ display: "flex", gap: 10, alignItems: "center", color: "var(--ink)" }}>
        <input type="checkbox" style={{ width: "auto" }} checked={form.enabled}
               onChange={e => set("enabled", e.target.checked)} />
        Send one guided question every week</label>
      <label>Day</label>
      <select value={form.weekday} onChange={e => set("weekday", Number(e.target.value))}>
        {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
      </select>
      <label>Channel</label>
      <select value={form.channel} onChange={e => set("channel", e.target.value)}>
        <option value="email">Email</option><option value="whatsapp">WhatsApp</option>
        <option value="both">Email + WhatsApp</option>
      </select>
      <label>Email</label>
      <input value={form.email} onChange={e => set("email", e.target.value)} placeholder="papa@example.com" />
      <label>WhatsApp number (with country code)</label>
      <input value={form.phone} onChange={e => set("phone", e.target.value)} placeholder="+91 98765 43210" />
      <label>Language</label>
      <select value={form.language} onChange={e => set("language", e.target.value)}>
        <option value="en">English</option><option value="hi">हिन्दी</option>
        <option value="ta">தமிழ்</option><option value="te">తెలుగు</option>
        <option value="bn">বাংলা</option><option value="mr">मराठी</option>
      </select>
      <button className="btn" onClick={save}>Save weekly settings</button>{" "}
      <button className="btn secondary" onClick={sendNow}>Send this week's question now</button>
      {msg && <p style={{ color: "var(--accent)" }}>{msg}</p>}
    </div>
  );
}
