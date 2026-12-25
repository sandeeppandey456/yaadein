"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { login, register, flushPendingRecordings } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import GoogleSignIn from "@/components/GoogleSignIn";

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/dashboard";
  const { refresh } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState(""); const [email, setEmail] = useState("");
  const [password, setPassword] = useState(""); const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true); setErr("");
    try {
      if (mode === "register") await register(email, password, name);
      else await login(email, password);
      await flushPendingRecordings().catch(() => null);
      await refresh(); router.push(next);
    } catch (e: any) {
      setErr(e?.message || "Could not reach the Yaadein backend — demo mode still works without logging in.");
    } finally { setBusy(false); }
  }
  return (
    <main><h2 className="section">{mode === "login" ? "Welcome back" : "Begin your book"}</h2>
      <p className="sub">Log in to save recordings, invite family and export your book. No account? Explore the demo freely.</p>
      <div className="promptcard" style={{ textAlign: "left" }}>
        <GoogleSignIn next={next} />
        {mode === "register" && <><label>Your name</label>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Sandeep" /></>}
        <label>Email</label>
        <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
        <label>Password</label>
        <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="8+ characters" />
        {err && <p style={{ color: "#a11" }}>{err}</p>}
        <button className="btn" disabled={busy || !email || password.length < 8} onClick={submit}>
          {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}</button>
        <p style={{ color: "var(--muted)" }}>
          {mode === "login" ? "New to Yaadein? " : "Already have an account? "}
          <button style={{ background: "none", border: "none", color: "var(--accent)", cursor: "pointer", font: "inherit" }}
            onClick={() => setMode(mode === "login" ? "register" : "login")}>
            {mode === "login" ? "Create an account" : "Log in"}</button></p>
      </div></main>
  );
}
export default function Login() { return <Suspense><LoginForm /></Suspense>; }
