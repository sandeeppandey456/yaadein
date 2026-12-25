"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { flushPendingRecordings, getStoredUser, isLoggedIn } from "@/lib/api";
import { listPendingForUser } from "@/lib/pending";
import { useAuth } from "@/lib/auth";

/** Saved-on-device recordings: whenever the user is signed in (any page),
 *  upload this account's pending items automatically with visible progress.
 *  Failures show the real error with Retry; pending rows stay in IndexedDB
 *  and are scoped by account so they never leak into another login. */
export default function PendingBanner() {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const [state, setState] = useState<"idle" | "working" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  const [chapter, setChapter] = useState<any>(null);
  const attemptedFor = useRef<string>("");

  const run = useCallback(async (force = false) => {
    if (!user || !isLoggedIn()) return;
    const pending = await listPendingForUser(user.id);
    if (!pending.length) { if (!force) setState("idle"); return; }
    const key = `${user.id}:${pending.map(p => p.id).join(",")}`;
    if (!force && attemptedFor.current === key) return; // already tried; wait for Retry
    attemptedFor.current = key;
    setState("working");
    setMsg(`Found ${pending.length} saved recording${pending.length > 1 ? "s" : ""} on this device — uploading to ${user.email}…`);
    const r = await flushPendingRecordings(user.id, setMsg);
    // If the session was rejected/cleared or the account changed while the
    // upload was running, don't flash an error while logged out.
    if (!isLoggedIn() || getStoredUser()?.id !== user.id) {
      setChapter(null); setState("idle"); return;
    }
    if (r.chapters.length) {
      setChapter(r.chapters[r.chapters.length - 1]);
      setState(r.remaining ? "error" : "done");
      setMsg(r.remaining
        ? `Chapter created, but ${r.remaining} recording(s) could not upload: ${r.errors[0] || "unknown error"}`
        : "Your saved recording is now a chapter ✨");
    } else if (r.errors.length) {
      setState("error");
      setMsg(`We couldn't upload your saved recording: ${r.errors[0] || "unknown error"}. It's still safe on this device.`);
    } else {
      setState("idle");
    }
  }, [user]);

  // Trigger: auth state known, every navigation, and when the account changes.
  useEffect(() => {
    if (!user) { setState("idle"); setChapter(null); attemptedFor.current = ""; return; }
    if (!loading) run();
  }, [loading, user, pathname, run]);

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
