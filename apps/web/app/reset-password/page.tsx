"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { resetPassword } from "@/lib/api";
import { useAuth } from "@/lib/auth";

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") || "";
  const { refresh } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    setErr("");
    if (password.length < 8) { setErr("Use at least 8 characters."); return; }
    if (password !== confirm) { setErr("Passwords don't match."); return; }
    setBusy(true);
    try {
      await resetPassword(token, password);
      await refresh();
      setDone(true);
      setTimeout(() => router.push("/dashboard"), 800);
    } catch (e: any) {
      setErr(e?.message || "Could not reset your password — the link may have expired.");
    } finally { setBusy(false); }
  }

  if (!token) return (
    <main><h2 className="section">Reset password</h2>
      <p className="sub">This reset link is missing its token. <Link href="/login" style={{ color: "var(--accent)" }}>Request a new one</Link>.</p></main>);

  return (
    <main><h2 className="section">Choose a new password</h2>
      <div className="promptcard" style={{ textAlign: "left" }}>
        {done ? <p style={{ color: "var(--accent)" }}>✓ Password updated — taking you to your dashboard…</p> : <>
          <label>New password</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="8+ characters" />
          <label>Confirm password</label>
          <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="Repeat password" />
          {err && <p style={{ color: "#a11" }}>{err}</p>}
          <button className="btn" disabled={busy || !password || !confirm} onClick={submit}>
            {busy ? "Saving…" : "Reset password"}</button>
        </>}
      </div></main>);
}
export default function ResetPasswordPage() { return <Suspense><ResetForm /></Suspense>; }
