"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PROVIDERS } from "@/lib/providers";
import { LANGUAGES } from "@/lib/demo";
import { useAuth } from "@/lib/auth";
import {
  ensureStoryteller, getProviderCatalogue, getProviderPrefs, saveProviderPrefs,
  updateProfile, setPassword as savePassword, resendVerification, unlinkGoogle,
  logout as apiLogout, updateStoryteller, getConsentText, getVoiceProfile, enrolVoice,
} from "@/lib/api";
import GoogleSignIn from "@/components/GoogleSignIn";
import WeeklySettings from "@/components/WeeklySettings";
import WhatsAppSettings from "@/components/WhatsAppSettings";
import RecordingLinkSettings from "@/components/RecordingLinkSettings";

type ProviderOpt = { id: string; label: string; note: string; configured?: boolean };
type Catalogue = { llm: ProviderOpt[]; transcription: ProviderOpt[]; tts: ProviderOpt[] };

const FALLBACK_CONSENT = ("I confirm this is my own voice (or I have the storyteller's explicit permission), "
  + "and I consent to Yaadein creating a voice model used only to narrate my own stories.");

function fallbackCatalogue(): Catalogue {
  const conv = (rows: readonly (readonly string[])[]) =>
    rows.map(([id, label, note]) => ({ id, label, note, configured: id === "mock" }));
  return {
    llm: conv(PROVIDERS.llm),
    transcription: conv(PROVIDERS.transcription),
    tts: conv(PROVIDERS.tts),
  };
}

function fromCatalogue(cat: any): Catalogue | null {
  if (!cat || !Array.isArray(cat.llm)) return null;
  const map = (rows: any[]): ProviderOpt[] => (rows || []).map(r => ({
    id: String(r.id),
    label: r.label || String(r.id),
    note: `${r.free_tier || ""}${r.configured ? " · ready" : " · add key"}`.replace(/^ · /, ""),
    configured: Boolean(r.configured),
  }));
  return { llm: map(cat.llm), transcription: map(cat.transcription), tts: map(cat.tts) };
}

function ProviderSelect({ label, options, value, onChange }: {
  label: string; options: ProviderOpt[]; value: string; onChange: (v: string) => void;
}) {
  return (<>
    <label>{label}</label>
    <select value={value} onChange={e => onChange(e.target.value)}>
      {options.map(o => <option key={o.id} value={o.id}>{o.label} — {o.note}</option>)}
    </select>
  </>);
}

export default function Settings() {
  const router = useRouter();
  const { user, loading: authLoading, refresh } = useAuth();

  // ---- AI providers
  const [catalogue, setCatalogue] = useState<Catalogue>(fallbackCatalogue);
  const [llm, setLlm] = useState("gemini");
  const [llmModel, setLlmModel] = useState("");
  const [stt, setStt] = useState("sarvam");
  const [tts, setTts] = useState("elevenlabs");
  const [provBusy, setProvBusy] = useState(false);
  const [provMsg, setProvMsg] = useState("");
  const [provErr, setProvErr] = useState("");

  // ---- Voice profile
  const [st, setSt] = useState<any>(null);
  const [stName, setStName] = useState("");
  const [stLang, setStLang] = useState("en");
  const [stBusy, setStBusy] = useState(false);
  const [stMsg, setStMsg] = useState("");
  const [stErr, setStErr] = useState("");
  const [consentText, setConsentText] = useState(FALLBACK_CONSENT);
  const [consentVersion, setConsentVersion] = useState("v1");
  const [consent, setConsent] = useState(false);
  const [voiceProfile, setVoiceProfile] = useState<any>(null);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState("");
  const [voiceErr, setVoiceErr] = useState("");

  // ---- Account
  const [profileName, setProfileName] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState("");
  const [profileErr, setProfileErr] = useState("");
  const [verifyMsg, setVerifyMsg] = useState("");
  const [verifyUrl, setVerifyUrl] = useState("");
  const [verifyErr, setVerifyErr] = useState("");
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [linkMsg, setLinkMsg] = useState("");
  const [linkErr, setLinkErr] = useState("");

  // Public catalogue + consent wording (works logged out too).
  useEffect(() => {
    let cancelled = false;
    getProviderCatalogue()
      .then(cat => {
        const live = fromCatalogue(cat);
        if (!cancelled && live) setCatalogue(live);
      })
      .catch(() => { /* offline: keep fallback list */ });
    getConsentText()
      .then(r => {
        if (cancelled) return;
        if (r?.text) setConsentText(r.text);
        if (r?.version) setConsentVersion(r.version);
      })
      .catch(() => { /* keep fallback wording */ });
    return () => { cancelled = true; };
  }, []);

  // Reset signed-in state when the account changes / logs out.
  useEffect(() => {
    setProfileName(user?.name || "");
    setSt(null); setStName(""); setVoiceProfile(null); setConsent(false);
    setProvMsg(""); setProvErr(""); setStMsg(""); setStErr("");
    setVoiceMsg(""); setVoiceErr(""); setProfileMsg(""); setProfileErr("");
    setVerifyMsg(""); setVerifyUrl(""); setVerifyErr("");
    setCurrentPw(""); setNewPw(""); setPwMsg(""); setPwErr("");
    setLinkMsg(""); setLinkErr("");
    if (!user) return;
    let cancelled = false;
    (async () => {
      getProviderPrefs().then(prefs => {
        if (cancelled || !prefs) return;
        if (prefs.llm_provider) setLlm(prefs.llm_provider);
        setLlmModel(prefs.llm_model || "");
        if (prefs.transcription_provider) setStt(prefs.transcription_provider);
        if (prefs.tts_provider) setTts(prefs.tts_provider);
      }).catch(() => {});
      try {
        const s = await ensureStoryteller(user.name || "");
        if (cancelled) return;
        setSt(s); setStName(s.display_name || ""); setStLang(s.language || "en");
        const vp = await getVoiceProfile(s.id).catch(() => null);
        if (cancelled) return;
        setVoiceProfile(vp);
        if (vp?.consent_given) setConsent(true);
      } catch { /* leave empty; user can retry by saving */ }
    })();
    return () => { cancelled = true; };
  }, [user]);

  async function saveProviders() {
    if (!user) { setProvErr("Log in to save your provider preferences."); return; }
    setProvBusy(true); setProvErr(""); setProvMsg("");
    try {
      await saveProviderPrefs({
        llm_provider: llm, llm_model: llmModel,
        transcription_provider: stt, tts_provider: tts,
      });
      setProvMsg("✓ Provider preferences saved to your account.");
    } catch (e: any) {
      setProvErr(e?.message || "Could not save provider preferences.");
    } finally { setProvBusy(false); }
  }

  async function saveStoryteller() {
    if (!st?.id || !stName.trim()) return;
    setStBusy(true); setStErr(""); setStMsg("");
    try {
      const updated = await updateStoryteller(st.id, { display_name: stName.trim(), language: stLang });
      setSt(updated); setStName(updated.display_name || stName.trim());
      setStMsg("✓ Storyteller profile saved.");
    } catch (e: any) {
      setStErr(e?.message || "Could not save your storyteller profile.");
    } finally { setStBusy(false); }
  }

  async function enrol() {
    if (!st?.id || !consent) return;
    setVoiceBusy(true); setVoiceErr(""); setVoiceMsg("");
    try {
      await enrolVoice({
        storyteller_id: st.id, consent_given: true, consent_text_version: consentVersion,
        // Let the backend use the storyteller's latest recordings as voice samples.
        sample_recording_ids: [],
      });
      const vp = await getVoiceProfile(st.id).catch(() => null);
      if (vp) setVoiceProfile(vp);
      setVoiceMsg("✓ Consent recorded and your voice profile is ready.");
    } catch (e: any) {
      setVoiceErr(e?.message || "Could not enrol your voice. Please try again.");
    } finally { setVoiceBusy(false); }
  }

  async function saveProfile() {
    if (!profileName.trim()) return;
    setProfileBusy(true); setProfileErr(""); setProfileMsg("");
    try {
      await updateProfile(profileName.trim());
      await refresh();
      if (st && !stName) setStName(profileName.trim());
      setProfileMsg("✓ Name updated.");
    } catch (e: any) {
      setProfileErr(e?.message || "Could not update your name.");
    } finally { setProfileBusy(false); }
  }

  async function resend() {
    setVerifyErr(""); setVerifyMsg(""); setVerifyUrl("");
    try {
      const r = await resendVerification();
      if (r.already_verified) { setVerifyMsg("Your email is already verified."); await refresh(); return; }
      setVerifyMsg("Verification email sent — check your inbox.");
      if (r.verification_url) setVerifyUrl(r.verification_url);
    } catch (e: any) {
      setVerifyErr(e?.message || "Could not send the verification email.");
    }
  }

  async function submitPassword() {
    setPwBusy(true); setPwErr(""); setPwMsg("");
    try {
      await savePassword(newPw, user?.has_password ? currentPw : undefined);
      await refresh();
      setCurrentPw(""); setNewPw("");
      setPwMsg(user?.has_password ? "✓ Password changed." : "✓ Password set — you can now log in with email too.");
    } catch (e: any) {
      setPwErr(e?.message || "Could not save your password.");
    } finally { setPwBusy(false); }
  }

  async function unlink() {
    setLinkErr(""); setLinkMsg("");
    try {
      await unlinkGoogle();
      await refresh();
      setLinkMsg("Google account disconnected.");
    } catch (e: any) {
      setLinkErr(e?.message || "Could not disconnect Google.");
    }
  }

  function logoutAll() {
    apiLogout();
    router.push("/");
  }

  return (
    <main>
      <h2 className="section">Settings</h2>
      <p className="sub">Voice profile and AI providers. Everything works in free demo (mock) mode until you add keys.</p>

      {!authLoading && !user && (
        <div className="promptcard" style={{ textAlign: "left" }}>
          <h3 style={{ fontWeight: "normal", fontSize: 24 }}>👤 Account</h3>
          <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
            You&apos;re browsing in demo mode. <Link href="/login?next=/settings" style={{ color: "var(--accent)" }}>Log in or create an account</Link>{" "}
            to save provider preferences, enrol a voice and manage your profile.
          </p>
        </div>
      )}

      {user && (
        <div className="promptcard" style={{ textAlign: "left" }}>
          <h3 style={{ fontWeight: "normal", fontSize: 24 }}>👤 Account</h3>
          <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
            Signed in as <b style={{ color: "var(--ink)" }}>{user.email}</b>{" "}
            {user.email_verified
              ? <span style={{ color: "var(--accent)" }}>· email verified ✓</span>
              : <span style={{ color: "#a11" }}>· email not verified</span>}
          </p>
          {!user.email_verified && (
            <div style={{ marginTop: 12 }}>
              <button className="btn secondary" onClick={resend}>Send verification email</button>
              {verifyMsg && <p style={{ color: "var(--accent)" }}>{verifyMsg}</p>}
              {verifyUrl && <p><a href={verifyUrl} style={{ color: "var(--accent)", wordBreak: "break-all" }}>{verifyUrl}</a></p>}
              {verifyErr && <p style={{ color: "#a11" }}>{verifyErr}</p>}
            </div>
          )}

          <label>Your name</label>
          <input value={profileName} onChange={e => setProfileName(e.target.value)} placeholder="Your name" />
          <button className="btn" disabled={profileBusy || !profileName.trim()} onClick={saveProfile}>
            {profileBusy ? "Saving…" : "Save name"}
          </button>
          {profileMsg && <p style={{ color: "var(--accent)" }}>{profileMsg}</p>}
          {profileErr && <p style={{ color: "#a11" }}>{profileErr}</p>}

          <h4 style={{ fontWeight: "normal", marginTop: 28 }}>Password</h4>
          {user.has_password
            ? <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
                You can log in with your email and password. Changing it signs out other devices.</p>
            : <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
                This account was created with Google. Set a password so you can also log in with email.</p>}
          {user.has_password && <>
            <label>Current password</label>
            <input type="password" value={currentPw} onChange={e => setCurrentPw(e.target.value)}
                   placeholder="Current password" autoComplete="current-password" />
          </>}
          <label>{user.has_password ? "New password" : "Password"}</label>
          <input type="password" value={newPw} onChange={e => setNewPw(e.target.value)}
                 placeholder="8+ characters" autoComplete="new-password" />
          <button className="btn" disabled={pwBusy || newPw.length < 8 || (Boolean(user.has_password) && !currentPw)}
                  onClick={submitPassword}>
            {pwBusy ? "Saving…" : user.has_password ? "Change password" : "Set password"}
          </button>
          {pwMsg && <p style={{ color: "var(--accent)" }}>{pwMsg}</p>}
          {pwErr && <p style={{ color: "#a11" }}>{pwErr}</p>}

          <h4 style={{ fontWeight: "normal", marginTop: 28 }}>Google sign-in</h4>
          {user.google_linked
            ? <>
                <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>Google is connected to this account.</p>
                <button className="btn secondary" onClick={unlink}>Disconnect Google</button>
                {linkMsg && <p style={{ color: "var(--accent)" }}>{linkMsg}</p>}
                {linkErr && <p style={{ color: "#a11" }}>{linkErr}</p>}
              </>
            : <>
                <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
                  Connect the Google account with this same email to sign in with one tap next time.
                </p>
                <GoogleSignIn mode="link" onDone={() => setLinkMsg("Google account connected ✓")} />
                {linkMsg && <p style={{ color: "var(--accent)" }}>{linkMsg}</p>}
                {linkErr && <p style={{ color: "#a11" }}>{linkErr}</p>}
              </>}

          <h4 style={{ fontWeight: "normal", marginTop: 28 }}>Sessions</h4>
          <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
            Logging out signs you out on every device where this account is signed in.</p>
          <button className="btn secondary" onClick={logoutAll}>Log out of all devices</button>
        </div>
      )}

      <div className="promptcard" style={{ textAlign: "left" }}>
        <h3 style={{ fontWeight: "normal", fontSize: 24 }}>🤖 AI providers</h3>
        <ProviderSelect label="Chapter writing (LLM)" options={catalogue.llm} value={llm} onChange={setLlm} />
        <ProviderSelect label="Transcription (speech → text)" options={catalogue.transcription} value={stt} onChange={setStt} />
        <ProviderSelect label="Narration voice (text → speech / cloning)" options={catalogue.tts} value={tts} onChange={setTts} />
        <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
          Recommended free stack: <b>Gemini or Groq</b> for chapters, <b>Groq Whisper or Sarvam</b> (best for Hindi)
          for transcription, <b>ElevenLabs</b> for voice cloning. Keys are set as server environment variables —
          never in the browser. See the README provider matrix.</p>
        <button className="btn" disabled={provBusy} onClick={saveProviders}>
          {provBusy ? "Saving…" : user ? "Save provider preferences" : "Log in to save preferences"}
        </button>
        {provMsg && <p style={{ color: "var(--accent)" }}>{provMsg}</p>}
        {provErr && <p style={{ color: "#a11" }}>{provErr}</p>}
      </div>

      <div className="promptcard" style={{ textAlign: "left" }}>
        <h3 style={{ fontWeight: "normal", fontSize: 24 }}>🎙️ Voice profile</h3>
        {!user
          ? <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
              <Link href="/login?next=/settings" style={{ color: "var(--accent)" }}>Log in</Link>{" "}
              to set up your storyteller profile and voice consent.
            </p>
          : <>
              <label>Storyteller name</label>
              <input value={stName} onChange={e => setStName(e.target.value)} placeholder="Your name" />
              <label>Preferred language</label>
              <select value={stLang} onChange={e => setStLang(e.target.value)}>
                {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
              </select>
              <button className="btn secondary" disabled={stBusy || !st?.id || !stName.trim()} onClick={saveStoryteller}>
                {stBusy ? "Saving…" : "Save storyteller profile"}
              </button>
              {stMsg && <p style={{ color: "var(--accent)" }}>{stMsg}</p>}
              {stErr && <p style={{ color: "#a11" }}>{stErr}</p>}

              <h4 style={{ fontWeight: "normal", marginTop: 24 }}>Voice cloning consent</h4>
              <p style={{ color: "var(--muted)", lineHeight: 1.6 }}>
                Yaadein only clones a voice with explicit consent, and only to narrate that person&apos;s own stories.
                The voice model is never used for anything else, and consent can be withdrawn anytime.
                {voiceProfile && !voiceProfile.enrolled && (
                  <> We&apos;ll clone your voice from your latest story recordings
                    ({voiceProfile.recordings_available || 0} available) — record at least one story first.</>
                )}</p>
              <label style={{ display: "flex", gap: 10, alignItems: "flex-start", color: "var(--ink)" }}>
                <input type="checkbox" style={{ width: "auto", marginTop: 4 }} checked={consent}
                       onChange={e => setConsent(e.target.checked)} />
                <span>{consentText}</span>
              </label>
              <div style={{ marginTop: 22 }}>
                <button className="btn" disabled={!consent || voiceBusy || !st?.id} onClick={enrol}>
                  {voiceBusy ? "Enrolling…" : voiceProfile?.enrolled ? "Update voice profile" : "🎙️ Enrol voice"}
                </button>
                {voiceProfile?.consent_given && !voiceMsg && (
                  <p style={{ color: "var(--accent)" }}>
                    ✓ Consent recorded{voiceProfile?.enrolled ? " — voice profile ready." : "."}
                  </p>)}
                {voiceMsg && <p style={{ color: "var(--accent)" }}>{voiceMsg}</p>}
                {voiceErr && <p style={{ color: "#a11" }}>{voiceErr}</p>}
              </div>
            </>}
      </div>

      <RecordingLinkSettings />
      <WhatsAppSettings />
      <WeeklySettings />
    </main>
  );
}
