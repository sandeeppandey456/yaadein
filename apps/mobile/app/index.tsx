import { useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView } from "react-native";
import { Link } from "expo-router";
import { login, register } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { theme } from "@/lib/theme";

export default function Home() {
  const { user, loading, logout } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(""); const [err, setErr] = useState("");

  async function submit() {
    setBusy(true); setErr(""); setMsg("");
    try {
      const u = mode === "register"
        ? await register(email.trim(), password, name.trim())
        : await login(email.trim(), password);
      setPassword("");
      setMsg(`Namaste, ${u.name || u.email} 🙏`);
    } catch (e: any) {
      setErr(e?.message || "Could not reach the backend — check EXPO_PUBLIC_API_URL.");
    } finally { setBusy(false); }
  }

  async function doLogout() {
    await logout();
    setMsg(""); setErr("");
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.logo}>Yaadein.</Text>
      <Text style={styles.h1}>Your life,{"\n"}in your voice.</Text>
      <Text style={styles.sub}>Answer gentle questions by voice. Yaadein turns them into a
        keepsake book you can read — and hear in your own voice.</Text>

      {loading ? (
        <Text style={styles.sub}>Checking your session…</Text>
      ) : user ? (
        <View style={styles.account}>
          <Text style={styles.welcome}>Namaste, {user.name || user.email} 🙏</Text>
          <Text style={styles.sub}>{user.email}</Text>
          {msg ? <Text style={styles.sub}>{msg}</Text> : null}
          <Link href="/journey" asChild><TouchableOpacity style={styles.btn}>
            <Text style={styles.btnText}>🎙️ Start telling your story</Text></TouchableOpacity></Link>
          <Link href="/book" asChild><TouchableOpacity style={[styles.btn, styles.btnSecondary]}>
            <Text style={[styles.btnText, { color: theme.accent }]}>📖 Open my book</Text></TouchableOpacity></Link>
          <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={doLogout}>
            <Text style={[styles.btnText, { color: theme.accent }]}>Log out</Text></TouchableOpacity>
        </View>
      ) : (
        <>
          <Link href="/journey" asChild><TouchableOpacity style={styles.btn}>
            <Text style={styles.btnText}>🎙️ Explore the demo journey</Text></TouchableOpacity></Link>
          <Link href="/book" asChild><TouchableOpacity style={[styles.btn, styles.btnSecondary]}>
            <Text style={[styles.btnText, { color: theme.accent }]}>📖 Open the sample book</Text></TouchableOpacity></Link>

          <Text style={styles.h2}>{mode === "login" ? "Log in" : "Create your account"}</Text>
          <Text style={styles.sub}>Log in to save your recordings, chapters and book to your own account.</Text>
          {mode === "register" && (
            <TextInput style={styles.input} placeholder="Your name" value={name}
              onChangeText={setName} autoCapitalize="words" accessibilityLabel="Your name" />
          )}
          <TextInput style={styles.input} placeholder="Email" autoCapitalize="none"
            autoCorrect={false} keyboardType="email-address" value={email}
            onChangeText={setEmail} accessibilityLabel="Email" />
          <TextInput style={styles.input} placeholder={mode === "register" ? "Password (8+ characters)" : "Password"}
            secureTextEntry value={password} onChangeText={setPassword} accessibilityLabel="Password" />
          {err ? <Text style={styles.err}>{err}</Text> : null}
          {msg ? <Text style={styles.sub}>{msg}</Text> : null}
          <TouchableOpacity style={[styles.btn, (busy || !email.trim() || password.length < 8) && styles.disabled]}
            disabled={busy || !email.trim() || password.length < 8} onPress={submit}>
            <Text style={styles.btnText}>
              {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
            </Text></TouchableOpacity>
          <TouchableOpacity onPress={() => { setMode(mode === "login" ? "register" : "login"); setErr(""); setMsg(""); }}>
            <Text style={styles.switch}>
              {mode === "login" ? "New to Yaadein? Create an account" : "Already have an account? Log in"}
            </Text>
          </TouchableOpacity>
        </>
      )}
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
  welcome: { fontSize: 24, color: theme.ink },
  account: { gap: 14 },
  btn: { backgroundColor: theme.accent, borderRadius: 999, paddingVertical: 15,
         paddingHorizontal: 20, alignItems: "center" },
  btnSecondary: { backgroundColor: "transparent", borderWidth: 1.5, borderColor: theme.accent },
  btnText: { color: "#fff", fontSize: 17 },
  disabled: { opacity: 0.5 },
  input: { backgroundColor: "#fff", borderWidth: 1, borderColor: theme.line, borderRadius: 10,
           padding: 13, fontSize: 16 },
  err: { color: "#a11", fontSize: 15, lineHeight: 22 },
  switch: { color: theme.accent, fontSize: 15, textAlign: "center" },
});
