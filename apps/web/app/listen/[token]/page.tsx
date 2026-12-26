"use client";
import { use, useEffect, useState } from "react";
import { API_BASE } from "@/lib/api";

/** Public listening page behind the QR code printed in the book:
 *  hear the chapter narrated in the storyteller's own cloned voice.
 *  Owner-enabled only. */
export default function Listen({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [info, setInfo] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    fetch(`${API_BASE}/public/chapters/${encodeURIComponent(token)}`)
      .then(async r => { if (!r.ok) throw new Error(); setInfo(await r.json()); })
      .catch(() => setErr("This listening link is not available."));
  }, [token]);
  const hasAudio = info && (info.has_audio ?? info.has_original_audio);
  return (
    <main><div className="promptcard">
      {err ? <p style={{ fontSize: 20 }}>{err}</p> : !info ? <p>Loading…</p> : <>
        <div className="badge">Hear them say it</div>
        <p className="q">{info.title}</p>
        {info.summary && <p style={{ color: "var(--muted)" }}>{info.summary}</p>}
        <p style={{ fontSize: 18 }}>This chapter, narrated in {info.storyteller_name}&apos;s own voice:</p>
        {hasAudio
          ? <audio controls preload="metadata" style={{ width: "100%", margin: "16px 0" }}
                   src={`${API_BASE}${info.audio_url}?v=${encodeURIComponent(info.title || "")}`} />
          : <p style={{ color: "var(--muted)" }}>No narration is available for this chapter yet.</p>}
        <p style={{ color: "var(--muted)" }}>Yaadein · your life, in your voice</p>
      </>}
    </div></main>
  );
}
