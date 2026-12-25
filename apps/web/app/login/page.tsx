"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { login, register, forgotPassword, safeNextPath } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import GoogleSignIn from "@/components/GoogleSignIn";

function LoginForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"));
  const { refresh } = useAuth();
  const [mode, setMode] = useState<"login" | "register" | "forgot">("login");
  const [name, setName] = useState(""); const [email, setEmail] = useState("");
  const [password, setPassword] = useState(""); const [err, setErr] = useState("");
  const [msg, setMsg] = useState(""); const [devUrl, setDevUrl] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true); setErr(""); setMsg("");
    try {
      if (mode === "forgot") {
        const r = await forgotPassword(email);
        setMsg(r.message);
        if (r.dev_reset_url) setDevUrl(r.dev_reset_url);
        return;
      }
      if (mode === "register") await register(email, password, name);
      else await login(email, password);
      await refresh();
      router.push(next);
    } catch (e: any) {
      setErr(e?.message || "Could not reach the Yaadein backend — demo mode still works without logging in.");
    } finally { setBusy(false); }
  }
  return (
    <main><h2 className="section">
        {mode === "login" ? "Welcome back" : mode === "register" ? "Begin your book" : "Reset your password"}
      </h2>
      <p className="sub">
        {mode === "forgot"
          ? "Enter your account email and we'll send a reset link."
          : "Log in to save recordings, invite family and export your book. No account? Explore the demo freely."}
      </p>
      <div className="promptcard" style={{ textAlign: "left" }}>
        {mode !== "forgot" && <GoogleSignIn next={next} />}
        {mode === "register" && <><label>Your name</label>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Sandeep" /></>}
        <label>Email</label>
        <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
        {mode !== "forgot" && <><label>Password</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="8+ characters" /></>}
        {err && <p style={{ color: "#a11" }}>{err}</p>}
        {msg && <p style={{ color: "var(--accent)" }}>{msg}</p>}
        {devUrl && <p><a href={devUrl} style={{ color: "var(--accent)", wordBreak: "break-all" }}>{devUrl}</a></p>}
        <button className="btn" disabled={busy || !email || (mode !== "forgot" && password.length < 8)} onClick={submit}>
          {busy ? "Please wait…" : mode === "login" ? "Log in" : mode === "register" ? "Create account" : "Send reset link"}</button>
        {mode === "login" && (
          <p style={{ marginTop: 10 }}>
            <button style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", font: "inherit" }}
              onClick={() => { setMode("forgot"); setErr(""); setMsg(""); }}>Forgot password?</button>
          </p>)}
        <p style={{ color: "var(--muted)" }}>
          {mode === "forgot" ? <button style={{ background: "none", border: "none", color: "var(--accent)", cursor: "pointer", font: "inherit" }}
            onClick={() => { setMode("login"); setErr(""); setMsg(""); }}>← Back to log in</button>
            : <>
              {mode === "login" ? "New to Yaadein? " : "Already have an account? "}
              <button style={{ background: "none", border: "none", color: "var(--accent)", cursor: "pointer", font: "inherit" }}
                onClick={() => { setMode(mode === "login" ? "register" : "login"); setErr(""); setMsg(""); }}>
                {mode === "login" ? "Create an account" : "Log in"}</button>
            </>}</p>
      </div></main>
  );
}
export default function Login() { return <Suspense><LoginForm /></Suspense>; }
