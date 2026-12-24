/** Yaadein API client for mobile — same contract as apps/web/lib/api.ts.
 *  Set EXPO_PUBLIC_API_URL to your deployed backend (or LAN IP in dev). */
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

const BASE =
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra?.apiUrl as string) ||
  "http://localhost:8000";

const TOKEN_KEY = "yaadein_token";
export const getToken = () => SecureStore.getItemAsync(TOKEN_KEY);
export const setToken = (t: string | null) =>
  t ? SecureStore.setItemAsync(TOKEN_KEY, t) : SecureStore.deleteItemAsync(TOKEN_KEY);

export async function apiJson(path: string, init: RequestInit = {}) {
  const token = await getToken();
  const r = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  if (!r.ok) throw new Error(`Request failed (${r.status})`);
  return r.json();
}
const post = (path: string, body?: unknown) =>
  apiJson(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

export async function login(email: string, password: string) {
  const r = await post("/auth/login", { email, password });
  await setToken(r.token);
  return r.user;
}
export const getPrompts = (language = "en") => apiJson(`/prompts?language=${language}`);
export const getStorytellers = () => apiJson("/storytellers");
export async function ensureStoryteller(name = "Papa") {
  const list = await getStorytellers();
  return list[0] ?? post("/storytellers", { display_name: name, relation: "father", language: "en" });
}
export async function uploadRecording(storytellerId: string, uri: string, promptId?: string) {
  const form = new FormData();
  form.append("storyteller_id", storytellerId);
  if (promptId) form.append("prompt_id", promptId);
  // React Native FormData file part
  form.append("file", { uri, name: "story.m4a", type: "audio/m4a" } as unknown as Blob);
  return apiJson("/recordings", { method: "POST", body: form });
}
export const transcribe = (id: string) => post(`/recordings/${id}/transcribe`);
export const chapterFromRecording = (id: string) => post(`/chapters/from-recording/${id}`);
export const followups = (transcript: string, prompt_question: string) =>
  post("/prompts/followups", { transcript, prompt_question });
export const getChapters = (storytellerId: string) => apiJson(`/chapters?storyteller_id=${storytellerId}`);
export const getBooks = () => apiJson("/books");

export const appendChapterRecording = (chapterId: string, recordingId: string, instruction?: string) =>
  post(`/chapters/${chapterId}/answers`, { recording_id: recordingId, instruction });
export const nextQuestion = (storytellerId: string) =>
  apiJson(`/prompts/next?storyteller_id=${storytellerId}`);
