"use client";
import { shareText, waMeUrl } from "@/lib/share";

/** WhatsApp share + native share buttons for a chapter / book / invite. */
export default function ShareButtons({ text, title = "Yaadein", label = "Share on WhatsApp" }:
  { text: string; title?: string; label?: string }) {
  return (
    <span style={{ display: "inline-flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
      <a className="btn" href={waMeUrl(text)} target="_blank" rel="noopener noreferrer"
         style={{ background: "#25d366", borderColor: "#1da851", color: "#fff" }}>
        💬 {label}
      </a>
      <button className="btn secondary" onClick={() => shareText(text, title)}>
        ↗ Share…
      </button>
    </span>
  );
}
