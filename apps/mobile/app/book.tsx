import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, StyleSheet, View } from "react-native";
import { Link } from "expo-router";
import { ensureStoryteller, getChapters } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { theme } from "@/lib/theme";

const DEMO = [{ id: "demo-1", title: "The House by the Railway Line",
  body_markdown: "The house I grew up in was a small house near the railway line in our town. Every morning my mother would light the chulha, and the whole courtyard smelled of wood smoke and chai." }];

export default function Book() {
  const { user, loading: authLoading } = useAuth();
  const [chapters, setChapters] = useState<any[]>(DEMO);
  const [demo, setDemo] = useState(true);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setChapters(DEMO); setDemo(true); setLoading(false); setErr("");
      return;
    }
    let cancelled = false;
    setLoading(true); setErr(""); setDemo(false);
    (async () => {
      try {
        const st = await ensureStoryteller();
        const rows = await getChapters(st.id);
        if (!cancelled) setChapters(rows || []);
      } catch (e: any) {
        if (!cancelled) {
          setChapters([]);
          setErr(e?.message || "Couldn't load your chapters — check your connection.");
        }
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [user, authLoading]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.h1}>Your keepsake book</Text>
      {demo && <Text style={styles.sub}>Sample chapter — log in on Home and record to save your own stories.</Text>}
      {loading && <ActivityIndicator color={theme.accent} />}
      {err ? <Text style={styles.err}>{err}</Text> : null}
      {!loading && !demo && !err && chapters.length === 0 && (
        <View style={styles.empty}>
          <Text style={styles.title}>Your book is waiting for its first chapter</Text>
          <Text style={styles.sub}>Record one memory and it will appear here.</Text>
          <Link href="/record" asChild>
            <TouchableOpacity style={styles.btn}><Text style={styles.btnText}>🎙️ Record your first story</Text></TouchableOpacity>
          </Link>
        </View>
      )}
      {chapters.map((c, i) => (
        <View key={c.id} style={styles.page}>
          <Text style={styles.chapNo}>CHAPTER {i + 1}</Text>
          <Text style={styles.title}>{c.title}</Text>
          {String(c.body_markdown || "").split("\n\n").map((p: string, j: number) => (
            <Text key={j} style={styles.body}>{p}</Text>))}
          <Text style={styles.pageNo}>{i + 1}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.cream },
  content: { padding: 20, gap: 18 },
  h1: { fontSize: 30, color: theme.ink, textAlign: "center" },
  sub: { fontSize: 15, color: theme.muted, textAlign: "center" },
  err: { fontSize: 15, color: "#a11", textAlign: "center", lineHeight: 22 },
  empty: { backgroundColor: theme.paper, borderWidth: 1, borderColor: theme.line, borderRadius: 14,
           padding: 26, gap: 14, alignItems: "center" },
  page: { backgroundColor: "#fffdf6", borderWidth: 1, borderColor: theme.line, borderRadius: 10,
          padding: 30, gap: 14, shadowColor: "#5a3c14", shadowOpacity: 0.15, shadowRadius: 12 },
  chapNo: { letterSpacing: 3, color: theme.accent, textAlign: "center", fontSize: 12 },
  title: { fontSize: 28, color: theme.ink, textAlign: "center" },
  body: { fontSize: 18, lineHeight: 29, color: theme.ink },
  pageNo: { textAlign: "center", color: theme.muted },
  btn: { backgroundColor: theme.accent, borderRadius: 999, paddingVertical: 14,
         paddingHorizontal: 24, alignItems: "center" },
  btnText: { color: "#fff", fontSize: 16 },
});
