"use client";
import { use, useEffect, useState } from "react";
import { API_BASE } from "@/lib/api";

/** Public listening page behind the QR code printed in the book:
 *  hear the storyteller's original recording. Owner-enabled only. */
export default function Listen({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [info, setInfo] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    fetch(`${API_BASE}/public/chapters/${encodeURIComponent(token)}`)
      .then(async r => { if (!r.ok) throw new Error(); setInfo(await r.json()); })
      .catch(() => setErr("This listening link is not available."));
  }, [token]);
  return (
    <main><div className="promptcard">
      {err ? <p style={{ fontSize: 20 }}>🙏 {err}</p> : !info ? <p>Loading…</p> : <>
        <div className="badge">🎧 Hear them say it</div>
        <p className="q">{info.title}</p>
        {info.summary && <p style={{ color: "var(--muted)" }}>{info.summary}</p>}
        <p style={{ fontSize: 18 }}>The original recording of {info.storyteller_name} telling this story:</p>
        {info.has_original_audio
          ? <audio controls autoPlay={false} style={{ width: "100%", margin: "16px 0" }}
                   src={`${API_BASE}${info.audio_url}`} />
          : <p style={{ color: "var(--muted)" }}>No original recording for this chapter.</p>}
        <p style={{ color: "var(--muted)" }}>Yaadein · your life, in your voice</p>
      </>}
    </div></main>
  );
}
