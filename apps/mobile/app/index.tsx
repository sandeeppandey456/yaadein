import { useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView } from "react-native";
import { Link } from "expo-router";
import { login } from "@/lib/api";
import { theme } from "@/lib/theme";

export default function Home() {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  async function doLogin() {
    try { const u = await login(email, password); setMsg(`Namaste, ${u.name || u.email} 🙏`); }
    catch { setMsg("Could not log in — check the backend URL / credentials."); }
  }
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.logo}>Yaadein.</Text>
      <Text style={styles.h1}>Your life,{"\n"}in your voice.</Text>
      <Text style={styles.sub}>Answer gentle questions by voice. Yaadein turns them into a
        keepsake book you can read — and hear in your own voice.</Text>
      <Link href="/journey" asChild><TouchableOpacity style={styles.btn}>
        <Text style={styles.btnText}>🎙️ Start telling your story</Text></TouchableOpacity></Link>
      <Link href="/book" asChild><TouchableOpacity style={[styles.btn, styles.btnSecondary]}>
        <Text style={[styles.btnText, { color: theme.accent }]}>📖 Open my book</Text></TouchableOpacity></Link>
      <Text style={styles.h2}>Log in</Text>
      <TextInput style={styles.input} placeholder="Email" autoCapitalize="none"
        keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={styles.input} placeholder="Password" secureTextEntry
        value={password} onChangeText={setPassword} />
      <TouchableOpacity style={styles.btn} onPress={doLogin}>
        <Text style={styles.btnText}>Log in</Text></TouchableOpacity>
      {msg ? <Text style={styles.sub}>{msg}</Text> : null}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.cream },
  content: { padding: 24, gap: 14 },
  logo: { fontSize: 28, fontWeight: "bold", color: theme.ink },
  h1: { fontSize: 42, color: theme.ink, lineHeight: 48 },
  h2: { fontSize: 22, color: theme.ink, marginTop: 18 },
  sub: { fontSize: 16, color: theme.muted, lineHeight: 24 },
  btn: { backgroundColor: theme.accent, borderRadius: 999, paddingVertical: 15, alignItems: "center" },
  btnSecondary: { backgroundColor: "transparent", borderWidth: 1.5, borderColor: theme.accent },
  btnText: { color: "#fff", fontSize: 17 },
  input: { backgroundColor: "#fff", borderWidth: 1, borderColor: theme.line, borderRadius: 10, padding: 13, fontSize: 16 },
});
