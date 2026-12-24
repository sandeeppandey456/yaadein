import { useEffect, useState } from "react";
import { ScrollView, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Link } from "expo-router";
import { getPrompts } from "@/lib/api";
import { theme, STAGES } from "@/lib/theme";

const FALLBACK = [{ id: "childhood-1", stage: "childhood",
  question: "Tell me about the house you grew up in. What did it smell like in the morning?" }];

export default function Journey() {
  const [prompts, setPrompts] = useState<any[]>(FALLBACK);
  useEffect(() => { getPrompts().then(setPrompts).catch(() => {}); }, []);
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.h1}>Your story journey</Text>
      <Text style={styles.sub}>Pick a question, answer by voice, and a chapter is born.</Text>
      {STAGES.map(s => {
        const qs = prompts.filter(p => p.stage === s.key);
        if (!qs.length) return null;
        return (
          <ScrollView key={s.key}>
            <Text style={styles.stage}>{s.icon} {s.label}</Text>
            {qs.slice(0, 5).map(p => (
              <Link key={p.id} asChild
                href={{ pathname: "/record", params: { prompt: p.question || p.question_en } }}>
                <TouchableOpacity style={styles.card}>
                  <Text style={styles.q}>{p.question || p.question_en}</Text>
                </TouchableOpacity>
              </Link>
            ))}
          </ScrollView>
        );
      })}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.cream },
  content: { padding: 24, gap: 12 },
  h1: { fontSize: 30, color: theme.ink },
  sub: { fontSize: 16, color: theme.muted },
  stage: { fontSize: 22, color: theme.ink, marginTop: 22, marginBottom: 8 },
  card: { backgroundColor: theme.paper, borderWidth: 1, borderColor: theme.line,
          borderRadius: 14, padding: 18, marginBottom: 10 },
  q: { fontSize: 17, color: theme.ink, lineHeight: 24 },
});
