"use client";
import { useState } from "react";
import Link from "next/link";
import { ensureStoryteller, ensureBook, downloadExport, isLoggedIn } from "@/lib/api";

/** Print-on-demand PDF + cover and audiobook export for the user's book. */
export default function ExportButtons() {
  const [busy, setBusy] = useState(""); const [err, setErr] = useState(""); const [qr, setQr] = useState(true);
  if (!isLoggedIn())
    return <p style={{ color: "var(--muted)" }}>
      <Link href="/login?next=/book" style={{ color: "var(--accent)" }}>Log in</Link>{" "}
      to export a print-ready PDF, cover and audiobook of your own book.</p>;
  async function run(kind: string, path: (bookId: string) => string, filename: string) {
    setBusy(kind); setErr("");
    try {
      const st = await ensureStoryteller();
      const book = await ensureBook(st.id);
      await downloadExport(path(book.id), filename);
    } catch (e: any) { setErr(e?.message || "Export failed — is the backend running?"); }
    finally { setBusy(""); }
  }
  const btn = (kind: string, label: string, path: (id: string) => string, file: string) => (
    <button key={kind} className="btn secondary" disabled={Boolean(busy)}
      onClick={() => run(kind, path, file)}>{busy === kind ? "Preparing…" : label}</button>
  );
  return (
    <div>
      <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
        {btn("pdf", "🖨️ Print interior (PDF)", id => `/books/${id}/print.pdf${qr ? "?qr_audio=true" : ""}`, "yaadein-interior.pdf")}
        {btn("cover", "📕 Cover (PDF)", id => `/books/${id}/cover.pdf`, "yaadein-cover.pdf")}
        {btn("mp3", "🎧 Audiobook (MP3)", id => `/books/${id}/audiobook?format=mp3`, "yaadein-audiobook.mp3")}
        {btn("zip", "🎧 Audiobook (ZIP)", id => `/books/${id}/audiobook?format=zip`, "yaadein-audiobook.zip")}
      </div>
      <label style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 12, color: "var(--muted)" }}>
        <input type="checkbox" style={{ width: "auto" }} checked={qr} onChange={e => setQr(e.target.checked)} />
        <span>Include QR codes in the printed book so family can scan and hear the original recordings
          (this turns on a listening link per chapter; you can turn it off per chapter anytime)</span>
      </label>
      {err && <p style={{ color: "#a11" }}>{err}</p>}
    </div>
  );
}
