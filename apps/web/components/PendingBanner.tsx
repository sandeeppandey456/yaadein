"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { flushPendingRecordings, isLoggedIn, onTokenChange } from "@/lib/api";
import { listPending } from "@/lib/pending";
import { useAuth } from "@/lib/auth";

/** Saved-on-device recordings: whenever the user is logged in (any page —
 *  record, dashboard, right after login) upload them automatically with
 *  visible progress, then link to the chapter. Failures show the real
 *  error with a Retry button; nothing fails silently. */
export default function PendingBanner() {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const [state, setState] = useState<"idle" | "working" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  const [chapter, setChapter] = useState<any>(null);
  const attemptedFor = useRef<string>("");

  const run = useCallback(async (force = false) => {
    if (!isLoggedIn()) return;
    const pending = await listPending();
    if (!pending.length) { if (!force) setState("idle"); return; }
    const key = pending.map(p => p.id).join(",");
    if (!force && attemptedFor.current === key) return; // already tried; wait for Retry
    attemptedFor.current = key;
    setState("working"); setMsg(`Found ${pending.length} saved recording${pending.length > 1 ? "s" : ""} on this device — uploading…`);
    const r = await flushPendingRecordings(setMsg);
    if (r.chapters.length) {
      setChapter(r.chapters[r.chapters.length - 1]);
      setState(r.remaining ? "error" : "done");
      setMsg(r.remaining
        ? `Chapter created, but ${r.remaining} recording(s) could not upload: ${r.errors[0] || "unknown error"}`
        : "Your saved recording is now a chapter ✨");
    } else {
      setState("error");
      setMsg(`We couldn't upload your saved recording: ${r.errors[0] || "unknown error"}. It's still safe on this device.`);
    }
  }, []);

  // Trigger: login state known, every navigation, and token appearing.
  useEffect(() => { if (!loading && user) run(); }, [loading, user, pathname, run]);
  useEffect(() => onTokenChange(t => { if (t) setTimeout(() => run(), 0); }), [run]);

  if (state === "idle") return null;
  return (
    <div className="promptcard" style={{ padding: "18px 22px", margin: "18px 0", textAlign: "left" }}
         role="status" aria-live="polite">
      <p style={{ margin: 0, fontSize: 17 }}>
        {state === "working" ? "⏳ " : state === "done" ? "✅ " : "⚠️ "}{msg}
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
        {chapter?.id && <Link href={`/chapter/${chapter.id}`} className="btn">Read my chapter →</Link>}
        {state === "error" && (
          <button className="btn secondary" onClick={() => run(true)}>↻ Retry upload</button>)}
        {state !== "working" && (
          <button className="btn secondary" onClick={() => setState("idle")}>Dismiss</button>)}
      </div>
    </div>
  );
}
