"use client";
import { useEffect, useRef, useState } from "react";
import { googleLogin } from "@/lib/api";
import { useAuth } from "@/lib/auth";

declare global { interface Window { google?: any } }

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

/** Google Identity Services button. Hidden entirely when
 *  NEXT_PUBLIC_GOOGLE_CLIENT_ID is not configured. */
export default function GoogleSignIn({ next = "/dashboard", onDone }:
  { next?: string; onDone?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { refresh } = useAuth();
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!CLIENT_ID) return;
    let cancelled = false;
    async function handleCredential(response: any) {
      try {
        await googleLogin(response.credential);
        await refresh();
        if (onDone) onDone();
        else window.location.href = next;
      } catch (e: any) {
        setErr(e?.message || "Google sign-in failed — try email login.");
      }
    }
    function init() {
      if (cancelled || !window.google?.accounts?.id || !ref.current) return;
      window.google.accounts.id.initialize({
        client_id: CLIENT_ID, callback: handleCredential,
      });
      window.google.accounts.id.renderButton(ref.current, {
        theme: "outline", size: "large", shape: "pill",
        text: "continue_with", width: 320,
      });
    }
    if (window.google?.accounts?.id) { init(); return; }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true; script.defer = true; script.onload = init;
    document.head.appendChild(script);
    return () => { cancelled = true; };
  }, [next, onDone, refresh]);

  if (!CLIENT_ID) return null;
  return (
    <div style={{ margin: "18px 0", textAlign: "center" }}>
      <div ref={ref} style={{ display: "flex", justifyContent: "center" }} />
      {err && <p style={{ color: "#a11" }}>{err}</p>}
      <p style={{ color: "var(--muted)", margin: "14px 0 0" }}>— or with email —</p>
    </div>
  );
}
