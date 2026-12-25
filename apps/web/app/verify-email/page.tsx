"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { verifyEmail } from "@/lib/api";
import { useAuth } from "@/lib/auth";

function VerifyInner() {
  const token = useSearchParams().get("token") || "";
  const { refresh } = useAuth();
  const [state, setState] = useState<"working" | "done" | "error">("working");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!token) { setState("error"); setMsg("This verification link is missing its token."); return; }
    verifyEmail(token)
      .then(async () => { await refresh().catch(() => null); setState("done"); })
      .catch((e: any) => { setState("error"); setMsg(e?.message || "This verification link is invalid or expired."); });
  }, [token, refresh]);
  return (
    <main><h2 className="section">Email verification</h2>
      <div className="promptcard" style={{ textAlign: "center" }}>
        {state === "working" && <p>Verifying your email…</p>}
        {state === "done" && <><p style={{ color: "var(--accent)" }}>✅ Your email is verified.</p>
          <Link href="/dashboard" className="btn">Go to my dashboard</Link></>}
        {state === "error" && <><p style={{ color: "#a11" }}>{msg}</p>
          <Link href="/login" className="btn secondary">Back to log in</Link></>}
      </div></main>);
}
export default function VerifyEmailPage() { return <Suspense><VerifyInner /></Suspense>; }
