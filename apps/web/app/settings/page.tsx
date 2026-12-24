"use client";
import { useState } from "react";
import { PROVIDERS } from "@/lib/providers";
import WeeklySettings from "@/components/WeeklySettings";
import WhatsAppSettings from "@/components/WhatsAppSettings";
import RecordingLinkSettings from "@/components/RecordingLinkSettings";

function ProviderSelect({ label, options, value, onChange }: any) {
  return (<>
    <label>{label}</label>
    <select value={value} onChange={e => onChange(e.target.value)}>
      {options.map(([id, name, note]: any) => <option key={id} value={id}>{name} — {note}</option>)}
    </select>
  </>);
}

export default function Settings() {
  const [consent, setConsent] = useState(false);
  const [saved, setSaved] = useState(false);
  const [llm, setLlm] = useState("gemini");
  const [stt, setStt] = useState("sarvam");
  const [tts, setTts] = useState("elevenlabs");
  return (
    <main>
      <h2 className="section">Settings</h2>
      <p className="sub">Voice profile and AI providers. Everything works in free demo (mock) mode until you add keys.</p>

      <div className="promptcard" style={{ textAlign: "left" }}>
        <h3 style={{ fontWeight: "normal", fontSize: 24 }}>🤖 AI providers</h3>
        <ProviderSelect label="Chapter writing (LLM)" options={PROVIDERS.llm} value={llm} onChange={setLlm} />
        <ProviderSelect label="Transcription (speech → text)" options={PROVIDERS.transcription} value={stt} onChange={setStt} />
        <ProviderSelect label="Narration voice (text → speech / cloning)" options={PROVIDERS.tts} value={tts} onChange={setTts} />
        <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
          Recommended free stack: <b>Gemini or Groq</b> for chapters, <b>Groq Whisper or Sarvam</b> (best for Hindi)
          for transcription, <b>ElevenLabs</b> for voice cloning. Keys are set as server environment variables —
          never in the browser. See the README provider matrix.</p>
      </div>

      <div className="promptcard" style={{ textAlign: "left" }}>
        <h3 style={{ fontWeight: "normal", fontSize: 24 }}>🎙️ Voice profile</h3>
        <label>Storyteller name</label><input defaultValue="Papa" />
        <label>Preferred language</label>
        <select defaultValue="hinglish"><option value="en">English</option><option value="hi">हिन्दी</option>
          <option value="hinglish">Hinglish (mix)</option><option value="ta">தமிழ்</option><option value="te">తెలుగు</option><option value="bn">বাংলা</option><option value="mr">मराठी</option></select>
        <h4 style={{ fontWeight: "normal" }}>Voice cloning consent</h4>
        <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
          Yaadein only clones a voice with explicit consent, and only to narrate that person's own stories.
          The voice model is never used for anything else, and consent can be withdrawn anytime.</p>
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", color: "var(--ink)" }}>
          <input type="checkbox" style={{ width: "auto", marginTop: 4 }} checked={consent}
                 onChange={e => setConsent(e.target.checked)} />
          <span>I confirm this is my own voice (or I have the storyteller's explicit permission), and I consent
                to Yaadein creating a voice model used only to narrate my own stories.</span>
        </label>
        <div style={{ marginTop: 22 }}>
          <button className="btn" disabled={!consent} onClick={() => setSaved(true)}>🎙️ Enrol voice (record 2–3 samples)</button>
          {saved && <p style={{ color: "var(--accent)" }}>✓ Consent recorded. In the full app, sample recording starts here.</p>}
        </div>
      </div>
      <RecordingLinkSettings />
      <WhatsAppSettings />
      <WeeklySettings />
    </main>
  );
}
