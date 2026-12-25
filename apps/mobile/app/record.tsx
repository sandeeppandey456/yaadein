import { useRef, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { useLocalSearchParams, Link } from "expo-router";
import { Audio } from "expo-av";
import { ensureStoryteller, uploadRecording, transcribe, chapterFromRecording, appendChapterRecording, followups } from "@/lib/api";
import { theme } from "@/lib/theme";

/** Record -> upload -> transcribe -> chapter -> adaptive follow-up. */
export default function Record() {
  const params = useLocalSearchParams<{ prompt?: string; prompt_id?: string }>();
  const [question, setQuestion] = useState(
    params.prompt || "Tell me about the house you grew up in. What did it smell like in the morning?");
  const [state, setState] = useState<"idle" | "recording" | "done" | "working" | "followup">("idle");
  const [uri, setUri] = useState<string | null>(null);
  const [note, setNote] = useState(""); const [followUp, setFollowUp] = useState("");
  const [chapter, setChapter] = useState<any>(null);
  const [answeringFollowUp, setAnsweringFollowUp] = useState(false);
  const recRef = useRef<Audio.Recording | null>(null);

  async function start() {
    const perm = await Audio.requestPermissionsAsync();
    if (!perm.granted) { setNote("Microphone permission is needed to record your story."); return; }
    await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
    const { recording } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
    recRef.current = recording; setState("recording");
  }
  async function stop() {
    await recRef.current?.stopAndUnloadAsync();
    setUri(recRef.current?.getURI() ?? null);
    setState("done");
  }
  async function createChapter() {
    if (!uri) return;
    setState("working"); setNote("Uploading your story…");
    try {
      const st = await ensureStoryteller();
      const rec = await uploadRecording(st.id, uri, answeringFollowUp ? undefined : params.prompt_id);
      setNote("Listening and transcribing…");
      const tr = await transcribe(rec.id);
      if (answeringFollowUp && chapter?.id) {
        // Follow-up answers merge into the original chapter.
        const merged = await appendChapterRecording(chapter.id, rec.id,
          `This answers the follow-up question: “${question}”`);
        setChapter(merged); setAnsweringFollowUp(false); setFollowUp("");
        setNote(`✨ Added to your chapter: “${merged.title}”`);
        setState("followup"); return;
      }
      setNote("Writing your chapter…");
      const ch = await chapterFromRecording(rec.id);
      setChapter(ch);
      setNote(`✨ Chapter created: “${ch.title}”`);
      try {
        const fu = await followups(tr.text, question);
        setFollowUp(fu.follow_ups?.[0] || "");
      } catch { setFollowUp(""); }
      setState("followup");
    } catch (e: any) {
      setNote(e?.message || "Could not save your story — log in on Home and check EXPO_PUBLIC_API_URL.");
      setState("done");
    }
  }
  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.badge}>Take your time — 2 to 5 minutes is perfect</Text>
        <Text style={styles.q}>{question}</Text>
        {state === "idle" && <>
          <TouchableOpacity style={styles.rec} onPress={start}><Text style={styles.recText}>🎙️</Text></TouchableOpacity>
          <Text style={styles.sub}>Tap to start telling your story</Text></>}
        {state === "recording" && <>
          <TouchableOpacity style={[styles.rec, styles.recording]} onPress={stop}>
            <Text style={styles.recText}>⏹</Text></TouchableOpacity>
          <Text style={styles.sub}>Recording… tap to finish</Text></>}
        {state === "done" && <>
          <TouchableOpacity style={styles.btn} onPress={createChapter}>
            <Text style={styles.btnText}>✨ Create my chapter</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={() => setState("idle")}>
            <Text style={[styles.btnText, { color: theme.accent }]}>Record again</Text></TouchableOpacity></>}
        {state === "working" && <Text style={styles.sub}>{note}</Text>}
        {state === "followup" && <>
          <Text style={styles.sub}>{note}</Text>
          {followUp ? <>
            <Text style={styles.badge}>One more thing…</Text>
            <Text style={styles.q}>{followUp}</Text>
            <TouchableOpacity style={styles.btn}
              onPress={() => { setQuestion(followUp); setAnsweringFollowUp(true); setState("idle"); }}>
              <Text style={styles.btnText}>🎙️ Answer this too</Text></TouchableOpacity></> : null}
          <Link href="/book" asChild><TouchableOpacity style={[styles.btn, styles.btnSecondary]}>
            <Text style={[styles.btnText, { color: theme.accent }]}>Open my book →</Text></TouchableOpacity></Link></>}
        {note && state !== "working" && state !== "followup" ? <Text style={styles.sub}>{note}</Text> : null}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.cream, padding: 20, justifyContent: "center" },
  card: { backgroundColor: theme.paper, borderWidth: 1, borderColor: theme.line,
          borderRadius: 20, padding: 28, gap: 16, alignItems: "center" },
  badge: { color: theme.accent, fontSize: 14 },
  q: { fontSize: 26, lineHeight: 36, color: theme.ink, textAlign: "center" },
  sub: { fontSize: 16, color: theme.muted, textAlign: "center" },
  rec: { width: 110, height: 110, borderRadius: 55, backgroundColor: theme.accent,
         alignItems: "center", justifyContent: "center" },
  recording: { backgroundColor: "#a11" },
  recText: { fontSize: 40 },
  btn: { backgroundColor: theme.accent, borderRadius: 999, paddingVertical: 14,
         paddingHorizontal: 28, alignItems: "center", alignSelf: "stretch" },
  btnSecondary: { backgroundColor: "transparent", borderWidth: 1.5, borderColor: theme.accent },
  btnText: { color: "#fff", fontSize: 17 },
});
