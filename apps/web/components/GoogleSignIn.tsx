"use client";
import { useEffect, useRef, useState } from "react";
import { googleLogin, linkGoogle, safeNextPath } from "@/lib/api";
import { useAuth } from "@/lib/auth";

declare global { interface Window { google?: any } }

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

/** Google Identity Services button. Hidden entirely when
 *  NEXT_PUBLIC_GOOGLE_CLIENT_ID is not configured.
 *  mode="login" signs in; mode="link" connects Google to the signed-in account. */
export default function GoogleSignIn({ next = "/dashboard", onDone, mode = "login" }:
  { next?: string; onDone?: () => void; mode?: "login" | "link" }) {
  const ref = useRef<HTMLDivElement>(null);
  const { refresh } = useAuth();
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!CLIENT_ID) return;
    let cancelled = false;
    async function handleCredential(response: any) {
      try {
        setErr("");
        if (mode === "link") {
          await linkGoogle(response.credential);
          await refresh();
          onDone?.();
          return;
        }
        await googleLogin(response.credential);
        await refresh();
        if (onDone) onDone();
        else window.location.href = safeNextPath(next);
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
    const existing = document.querySelector<HTMLScriptElement>('script[data-yaadein-gsi="1"]');
    if (existing) {
      existing.addEventListener("load", init);
      return () => { cancelled = true; existing.removeEventListener("load", init); };
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true; script.defer = true; script.dataset.yaadeinGsi = "1";
    script.onload = init;
    document.head.appendChild(script);
    return () => { cancelled = true; script.onload = null; };
  }, [next, onDone, refresh, mode]);

  if (!CLIENT_ID) return null;
  return (
    <div style={{ margin: "18px 0", textAlign: "center" }}>
      <div ref={ref} style={{ display: "flex", justifyContent: "center" }} />
      {err && <p style={{ color: "#a11" }}>{err}</p>}
      {mode === "login" && <p style={{ color: "var(--muted)", margin: "14px 0 0" }}>— or with email —</p>}
    </div>
  );
}
