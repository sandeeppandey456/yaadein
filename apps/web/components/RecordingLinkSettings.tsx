"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { isLoggedIn, ensureStoryteller, createRecordingLink, listRecordingLinks,
         revokeRecordingLink, uploadPhoto, listPhotos } from "@/lib/api";
import { waMeUrl } from "@/lib/share";

/** Owner tools: generate a no-login recording link to WhatsApp to a parent/
 *  grandparent, and upload family photos ("Tell me about this picture"). */
export default function RecordingLinkSettings() {
  const [link, setLink] = useState<any>(null);
  const [links, setLinks] = useState<any[]>([]);
  const [photos, setPhotos] = useState<any[]>([]);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(""); const [err, setErr] = useState(""); const [msg, setMsg] = useState("");

  async function refresh() {
    try {
      const st = await ensureStoryteller();
      setLinks(await listRecordingLinks(st.id));
      setPhotos(await listPhotos(st.id));
    } catch { /* demo mode */ }
  }
  useEffect(() => { if (isLoggedIn()) refresh(); }, []);

  if (!isLoggedIn()) return (
    <div className="promptcard" style={{ textAlign: "left" }}>
      <h3 style={{ fontWeight: "normal", fontSize: 24 }}>💌 No-login recording link</h3>
      <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
        <Link href="/login?next=/settings" style={{ color: "var(--accent)" }}>Log in</Link> to create a
        link your parents can tap on WhatsApp and record — no password for them.</p>
    </div>);

  async function makeLink(photoId?: string) {
    setBusy("link"); setErr("");
    try {
      const st = await ensureStoryteller();
      setLink(await createRecordingLink({ storyteller_id: st.id, photo_id: photoId }));
      refresh();
    } catch (e: any) { setErr(e?.message || "Could not create link"); }
    finally { setBusy(""); }
  }
  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setBusy("photo"); setErr("");
    try {
      const st = await ensureStoryteller();
      const ph = await uploadPhoto(st.id, file, caption);
      setCaption(""); setMsg("Photo added 📷 — now send it as a “Tell me about this picture” link.");
      refresh();
      setLink(await createRecordingLink({ storyteller_id: st.id, photo_id: ph.id }));
    } catch (e: any) { setErr(e?.message || "Photo upload failed"); }
    finally { setBusy(""); }
  }

  return (
    <div className="promptcard" style={{ textAlign: "left" }}>
      <h3 style={{ fontWeight: "normal", fontSize: 24 }}>💌 No-login recording link</h3>
      <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
        Set this up for your parents: send them one WhatsApp link. They tap it,
        see the next question (family questions first), and just speak — no
        account or password. Links expire in 14 days and can be revoked.</p>
      <button className="btn" disabled={Boolean(busy)} onClick={() => makeLink()}>
        {busy === "link" ? "Creating…" : "Create recording link"}</button>

      <h3 style={{ fontWeight: "normal", fontSize: 24, marginTop: 34 }}>📷 Tell me about this picture</h3>
      <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
        Upload a family photo and we&apos;ll make a link that shows it with the
        question “Tell me about this picture”. Photos also appear in the book
        reader and the printed PDF.</p>
      <input value={caption} onChange={e => setCaption(e.target.value)}
             placeholder="Caption (optional), e.g. Wedding, 1968" />
      <input type="file" accept="image/*" disabled={Boolean(busy)}
             onChange={e => onPhoto(e.target.files?.[0])} style={{ marginTop: 10 }} />
      {photos.length > 0 && <p style={{ color: "var(--muted)" }}>{photos.length} photo(s) in the book.</p>}

      {link && <div style={{ marginTop: 22, lineHeight: 1.7 }}>
        <p><b>Question:</b> “{link.question}”</p>
        <p style={{ wordBreak: "break-all" }}><b>Link:</b> {link.url}</p>
        <a className="btn" href={waMeUrl(link.whatsapp_text)} target="_blank" rel="noopener noreferrer"
           style={{ background: "#25d366", borderColor: "#1da851", color: "#fff" }}>
          💬 Send on WhatsApp</a>{" "}
        <button className="btn secondary"
          onClick={() => { navigator.clipboard?.writeText(link.url); setMsg("Link copied ✓"); }}>
          Copy link</button>
      </div>}
      {links.length > 0 && <>
        <h4 style={{ fontWeight: "normal", marginTop: 28 }}>Your links</h4>
        <ul style={{ lineHeight: 2, paddingLeft: 18 }}>
          {links.slice(0, 5).map(l => (
            <li key={l.id}>Used {l.uses}/{l.max_uses} · expires {String(l.expires_at).slice(0, 10)}
              {l.revoked ? " · revoked" : <>{" "}
                <button className="btn secondary" style={{ padding: "2px 12px", fontSize: 13 }}
                  onClick={async () => { await revokeRecordingLink(l.id); refresh(); }}>Revoke</button></>}
            </li>))}
        </ul></>}
      {msg && <p style={{ color: "var(--accent)" }}>{msg}</p>}
      {err && <p style={{ color: "#a11" }}>{err}</p>}
    </div>
  );
}
