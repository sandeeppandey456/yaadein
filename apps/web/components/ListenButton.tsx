"use client";
import { useState } from "react";
export default function ListenButton({ title, body }: { title: string; body: string[] }) {
  const [playing, setPlaying] = useState(false);
  function toggle() {
    if (playing) { speechSynthesis.cancel(); setPlaying(false); return; }
    const u = new SpeechSynthesisUtterance(`${title}. ${body.join(" ")}`);
    u.rate = 0.95; u.onend = () => setPlaying(false);
    speechSynthesis.speak(u); setPlaying(true);
  }
  return (
    <div className="player">
      <button className="btn" onClick={toggle}>{playing ? "⏸ Pause" : "🔊 Listen in my voice"}</button>
      <small style={{ color: "var(--muted)" }}>Demo uses your device voice; with a consented voice profile, this is the storyteller's cloned voice.</small>
    </div>
  );
}
