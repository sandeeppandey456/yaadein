import { useEffect, useState } from "react";
import { ScrollView, Text, StyleSheet, View } from "react-native";
import { ensureStoryteller, getChapters } from "@/lib/api";
import { theme } from "@/lib/theme";

const DEMO = [{ id: "demo-1", title: "The House by the Railway Line",
  body_markdown: "The house I grew up in was a small house near the railway line in our town. Every morning my mother would light the chulha, and the whole courtyard smelled of wood smoke and chai." }];

export default function Book() {
  const [chapters, setChapters] = useState<any[]>(DEMO);
  const [demo, setDemo] = useState(true);
  useEffect(() => {
    (async () => {
      try {
        const st = await ensureStoryteller();
        const rows = await getChapters(st.id);
        if (rows.length) { setChapters(rows); setDemo(false); }
      } catch { /* stay in demo */ }
    })();
  }, []);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.h1}>Your keepsake book</Text>
      {demo && <Text style={styles.sub}>Demo chapter — log in and record to see your own.</Text>}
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
  page: { backgroundColor: "#fffdf6", borderWidth: 1, borderColor: theme.line, borderRadius: 10,
          padding: 30, gap: 14, shadowColor: "#5a3c14", shadowOpacity: 0.15, shadowRadius: 12 },
  chapNo: { letterSpacing: 3, color: theme.accent, textAlign: "center", fontSize: 12 },
  title: { fontSize: 28, color: theme.ink, textAlign: "center" },
  body: { fontSize: 18, lineHeight: 29, color: theme.ink },
  pageNo: { textAlign: "center", color: theme.muted },
});
