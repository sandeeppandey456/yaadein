"use client";
import { useEffect, useState } from "react";
import { photoObjectUrl, originalAudioUrl, setAudioShare, reactToChapter,
         getReactions, downloadExport, uploadPhoto, ensureStoryteller } from "@/lib/api";
import { waMeUrl } from "@/lib/share";

/** Photos, "hear them say it" original audio, QR audio sharing, story card
 *  download, and family reactions for one live chapter. */
export default function ChapterExtras({ chapter }: { chapter: any }) {
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [audioUrl, setAudioUrl] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [reactions, setReactions] = useState<any>(chapter.reactions || {});
  const [recent, setRecent] = useState<any[]>([]);
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState("");

  useEffect(() => {
    (chapter.photos || []).forEach((ph: any) =>
      photoObjectUrl(ph.id).then(u => setPhotoUrls(prev => [...prev, u])).catch(() => {}));
    getReactions(chapter.id).then(r => { setReactions(r.reactions); setRecent(r.recent); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter.id]);

  async function playOriginal() {
    setBusy("audio");
    try {
      setAudioUrl(await originalAudioUrl(chapter.id));
      reactToChapter(chapter.id, "listen").then(r => setReactions(r.reactions)).catch(() => {});
    } catch { setMsg("Original recording not available."); }
    finally { setBusy(""); }
  }
  async function toggleShare() {
    setBusy("share");
    try {
      const r = await setAudioShare(chapter.id, !shareUrl);
      setShareUrl(r.url || "");
      setMsg(r.enabled
        ? "Listening link on - the printed QR code will play this chapter narrated in the storyteller's own cloned voice."
        : "Listening link off.");
    } catch (e: any) { setMsg(e?.message || "Only the book owner can change this."); }
    finally { setBusy(""); }
  }
  async function react(kind: string) {
    try { const r = await reactToChapter(chapter.id, kind); setReactions(r.reactions); }
    catch { /* family access needed */ }
  }
  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setBusy("photo");
    try {
      const st = await ensureStoryteller();
      const ph = await uploadPhoto(st.id, file, "", chapter.id);
      setPhotoUrls(prev => [...prev, URL.createObjectURL(file)]);
      setMsg("Photo added to this chapter 📷 It will appear in the book and printed PDF.");
    } catch (e: any) { setMsg(e?.message || "Photo upload failed"); }
    finally { setBusy(""); }
  }

  return (
    <section className="card" style={{ maxWidth: 760, margin: "30px auto", textAlign: "center" }}>
      {photoUrls.map((u, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={u} alt="Family photo for this chapter"
             style={{ maxWidth: "100%", borderRadius: 14, margin: "8px 0" }} />))}
      <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 12 }}>
        {chapter.has_original_audio && !audioUrl && (
          <button className="btn" disabled={Boolean(busy)} onClick={playOriginal}>
            {busy === "audio" ? "Loading…" : "🎧 Hear them say it (original recording)"}</button>)}
        <button className="btn secondary" onClick={() => react("heart")}>
          ❤️ {reactions.heart || ""}</button>
        <button className="btn secondary" onClick={() => react("clap")}>
          👏 {reactions.clap || ""}</button>
        <button className="btn secondary" onClick={() => react("tear")}>
          🥹 {reactions.tear || ""}</button>
        <span style={{ alignSelf: "center", color: "var(--muted)" }}>
          🎧 {reactions.listen || 0} listened</span>
      </div>
      {audioUrl && <audio controls autoPlay src={audioUrl} style={{ width: "100%", marginTop: 14 }} />}
      {recent.length > 0 && (
        <p style={{ color: "var(--muted)" }}>
          {recent.slice(0, 3).map((r: any) =>
            `${r.actor_name} ${r.kind === "listen" ? "listened" : r.kind === "heart" ? "loved this" : "reacted"}`).join(" · ")}
        </p>)}
      <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 16 }}>
        <label className="btn secondary" style={{ cursor: "pointer" }}>
          📷 Add a photo
          <input type="file" accept="image/*" hidden onChange={e => onPhoto(e.target.files?.[0])} />
        </label>
        <button className="btn secondary"
          onClick={() => downloadExport(`/chapters/${chapter.id}/card.png`, "yaadein-story-card.png")}>
          🖼️ Story card (image)</button>
        <a className="btn secondary" target="_blank" rel="noopener noreferrer"
           href={waMeUrl(`📖 “${chapter.title}”${chapter.summary ? `\n\n${chapter.summary}` : ""}\n\nFrom our Yaadein family book — ask me for the story card image!`)}>
          💬 Share card on WhatsApp</a>
        {chapter.has_original_audio && (
          <button className="btn secondary" disabled={Boolean(busy)} onClick={toggleShare}>
            {shareUrl ? "🔒 Turn off QR listening link" : "🔗 QR listening link for print"}</button>)}
      </div>
      {shareUrl && <p style={{ wordBreak: "break-all", color: "var(--muted)" }}>{shareUrl}</p>}
      {msg && <p style={{ color: "var(--accent)" }}>{msg}</p>}
    </section>
  );
}
