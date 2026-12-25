/** API client with auth + graceful demo fallback: if the backend is
 *  unreachable or the user is not logged in, the UI keeps working with
 *  seeded demo data. */
import { DEMO_PROMPTS, DEMO_CHAPTERS } from "./demo";

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
export { BASE as API_BASE };

const TOKEN_KEY = "yaadein_token";
export const getToken = () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY));
const tokenListeners = new Set<(t: string | null) => void>();
export const onTokenChange = (fn: (t: string | null) => void) => {
  tokenListeners.add(fn); return () => { tokenListeners.delete(fn); };
};
export const setToken = (t: string | null) => {
  if (typeof window === "undefined") return;
  if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY);
  tokenListeners.forEach(fn => { try { fn(t); } catch { /* listener error */ } });
};
export const isLoggedIn = () => Boolean(getToken());

export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function apiFetch(path: string, init: RequestInit = {}, timeoutMs = 30000) {
  const token = getToken();
  const r = await fetch(`${BASE}${path}`, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  if (!r.ok) {
    let msg = `Request failed (${r.status})`;
    try { msg = (await r.json()).detail || msg; } catch { /* keep default */ }
    if (r.status === 401 && token && getToken() === token) setToken(null);
    throw new ApiError(r.status, msg);
  }
  return r;
}
export async function apiJson(path: string, init: RequestInit = {}, timeoutMs?: number) {
  return (await apiFetch(path, init, timeoutMs)).json();
}
const post = (path: string, body?: unknown) =>
  apiJson(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

async function tryFetch(path: string, init?: RequestInit) {
  try { return await apiJson(path, init, 4000); } catch { return null; }
}

// ---- auth
export async function register(email: string, password: string, name: string) {
  const r = await post("/auth/register", { email, password, name });
  setToken(r.token); return r.user;
}
export async function login(email: string, password: string) {
  const r = await post("/auth/login", { email, password });
  setToken(r.token); return r.user;
}
export async function googleLogin(credential: string) {
  const r = await post("/auth/google", { credential });
  setToken(r.token); return r.user;
}
export const logout = () => setToken(null);
export const me = () => (isLoggedIn() ? tryFetch("/auth/me") : Promise.resolve(null));

// ---- story flow
export const getStorytellers = () => apiJson("/storytellers");
export const createStoryteller = (display_name: string, language = "en", relation = "self") =>
  post("/storytellers", { display_name, language, relation });
export async function ensureStoryteller(name = "Papa", language = "en") {
  const list = await getStorytellers();
  return list[0] ?? createStoryteller(name, language, "father");
}
export async function uploadRecording(storytellerId: string, blob: Blob, promptId?: string) {
  const form = new FormData();
  form.append("storyteller_id", storytellerId);
  if (promptId) form.append("prompt_id", promptId);
  form.append("file", blob, blob.type.includes("mp4") ? "story.m4a" : "story.webm");
  return apiJson("/recordings", { method: "POST", body: form }, 120000);
}
export type FlushResult = { chapters: any[]; errors: string[]; remaining: number };
let flushInFlight: Promise<FlushResult> | null = null;
/** Upload recordings saved while logged out / offline. Concurrent calls
 *  share one run; failures are REPORTED (never swallowed) and the
 *  recording stays pending for retry. */
export function flushPendingRecordings(
  onProgress?: (msg: string) => void): Promise<FlushResult> {
  if (flushInFlight) return flushInFlight;
  flushInFlight = (async (): Promise<FlushResult> => {
    if (!isLoggedIn()) return { chapters: [], errors: [], remaining: 0 };
    const { listPending, deletePending } = await import("./pending");
    const pending = await listPending();
    const chapters: any[] = []; const errors: string[] = [];
    for (const [i, rec] of pending.entries()) {
      try {
        onProgress?.(`Uploading saved recording ${i + 1} of ${pending.length}…`);
        const st = await ensureStoryteller();
        const up = await uploadRecording(st.id, rec.blob, rec.promptId);
        onProgress?.("Transcribing your saved recording…");
        await transcribe(up.id);
        onProgress?.("Writing your chapter…");
        chapters.push(await chapterFromRecording(up.id));
        await deletePending(rec.id);
      } catch (e: any) {
        errors.push(e?.message || "Upload failed");
      }
    }
    return { chapters, errors, remaining: (await listPending()).length };
  })().finally(() => { flushInFlight = null; });
  return flushInFlight;
}
export const transcribe = (recordingId: string) => post(`/recordings/${recordingId}/transcribe`);
export const chapterFromRecording = (recordingId: string) =>
  apiJson(`/chapters/from-recording/${recordingId}`, { method: "POST" }, 180000);
export const followups = (transcript: string, prompt_question: string) =>
  post("/prompts/followups", { transcript, prompt_question });

// ---- prompts / languages (demo fallback)
export async function getPrompts(language?: string) {
  const q = language ? `?language=${language}` : "";
  return (await tryFetch(`/prompts${q}`)) ?? DEMO_PROMPTS;
}
const withBody = (rows: any[]) =>
  rows.map((c: any) => ({ ...c, body: String(c.body_markdown || "").split("\n\n").filter(Boolean) }));
/** Real chapters only. Logged in: never silently substitute demo chapters —
 *  a slow cold start previously timed out at 4s and the user saw demo data
 *  instead of their own chapter. Throws on failure so UI can show an error. */
export async function getChapters(storytellerId?: string) {
  if (!isLoggedIn()) return DEMO_CHAPTERS;
  if (!storytellerId) return getAllMyChapters();
  return withBody(await apiJson(`/chapters?storyteller_id=${storytellerId}`, {}, 60000));
}
/** Chapters across ALL of the user's storytellers (recording may have used
 *  any of them; showing only storytellers[0] hid real chapters). */
export async function getAllMyChapters() {
  const sts = await getStorytellers();
  const lists = await Promise.all((sts || []).map((st: any) =>
    apiJson(`/chapters?storyteller_id=${st.id}`, {}, 60000).catch(() => [])));
  return withBody(lists.flat()).sort((a: any, b: any) =>
    String(a.created_at || "").localeCompare(String(b.created_at || "")));
}
export const backendHealth = () => tryFetch("/health");

// ---- books, family, comments
export const getBooks = () => apiJson("/books");
export const createBook = (storyteller_id: string, title: string, subtitle = "") =>
  post("/books", { storyteller_id, title, subtitle });
export async function ensureBook(storytellerId: string, title = "My Yaadein Book") {
  const books = await getBooks();
  return books.find((b: any) => b.storyteller_id === storytellerId) ?? createBook(storytellerId, title);
}
export const inviteFamily = (bookId: string, email: string, role = "viewer") =>
  post(`/books/${bookId}/invites`, { email, role });
export const getMembers = (bookId: string) => apiJson(`/books/${bookId}/members`);
export const acceptInvite = (token: string) => post("/invites/accept", { token });
export const invitePreview = (token: string) => apiJson(`/invites/${encodeURIComponent(token)}`);
export const getComments = (chapterId: string) => apiJson(`/chapters/${chapterId}/comments`);
export const addComment = (chapterId: string, body: string) =>
  post(`/chapters/${chapterId}/comments`, { body });
export const getFamilyQuestions = (bookId: string) => apiJson(`/books/${bookId}/questions`);
export const askFamilyQuestion = (bookId: string, question: string) =>
  post(`/books/${bookId}/questions`, { question });

// ---- weekly prompts
export const getWeeklySettings = (storytellerId: string) =>
  apiJson(`/weekly-prompts/settings?storyteller_id=${storytellerId}`);
export const saveWeeklySettings = (body: unknown) =>
  apiJson("/weekly-prompts/settings", { method: "PUT", body: JSON.stringify(body) });
export const runWeeklyNow = (storytellerId: string) =>
  post("/weekly-prompts/run", { storyteller_id: storytellerId, force: true });

// ---- downloads (print PDF, cover, audiobook)
export async function downloadExport(path: string, filename: string) {
  const r = await apiFetch(path, {}, 180000);
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---- WhatsApp Q&A channel
export const linkWhatsApp = (storyteller_id: string, phone: string) =>
  post("/whatsapp/link", { storyteller_id, phone });
export const whatsappStatus = (storytellerId: string) =>
  apiJson(`/whatsapp/status?storyteller_id=${storytellerId}`);
export const sendWhatsAppQuestion = (storyteller_id: string, phone?: string, prompt_id?: string) =>
  post("/whatsapp/send-question", { storyteller_id, phone, prompt_id });

// ---- editable chapters
export const getChapter = (id: string) => apiJson(`/chapters/${id}`);
export const updateChapter = (id: string, body: { edited_answer?: string; instruction?: string; title?: string; body_markdown?: string; status?: string }) =>
  apiJson(`/chapters/${id}`, { method: "PATCH", body: JSON.stringify(body) }, 120000);
export const appendChapterAnswer = (id: string, text: string, instruction?: string) =>
  apiJson(`/chapters/${id}/answers`, { method: "POST", body: JSON.stringify({ text, instruction }) }, 120000);
export const appendChapterRecording = (id: string, recordingId: string, instruction?: string) =>
  apiJson(`/chapters/${id}/answers`, { method: "POST", body: JSON.stringify({ recording_id: recordingId, instruction }) }, 180000);
export const getChapterVersions = (id: string) => apiJson(`/chapters/${id}/versions`);
export const restoreChapterVersion = (id: string, version: number) =>
  post(`/chapters/${id}/versions/${version}/restore`);

// ---- recording links (no-login), photos, original audio, cards, reactions
export const createRecordingLink = (body: { storyteller_id: string; prompt_id?: string; family_question_id?: string; photo_id?: string }) =>
  post("/recording-links", body);
export const listRecordingLinks = (storytellerId: string) =>
  apiJson(`/recording-links?storyteller_id=${storytellerId}`);
export const revokeRecordingLink = (id: string) =>
  apiJson(`/recording-links/${id}`, { method: "DELETE" });
export const publicLinkInfo = (token: string) =>
  fetch(`${BASE}/public/recording-links/${encodeURIComponent(token)}`).then(async r => {
    if (!r.ok) throw new ApiError(r.status, (await r.json().catch(() => ({}))).detail || "Link not valid");
    return r.json();
  });
export async function publicLinkRecord(token: string, blob: Blob) {
  const form = new FormData();
  form.append("file", blob, blob.type.includes("mp4") ? "story.m4a" : "story.webm");
  const r = await fetch(`${BASE}/public/recording-links/${encodeURIComponent(token)}/recordings`,
    { method: "POST", body: form, signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw new ApiError(r.status, (await r.json().catch(() => ({}))).detail || "Upload failed");
  return r.json();
}
export const publicLinkAnswer = (token: string, text: string) =>
  fetch(`${BASE}/public/recording-links/${encodeURIComponent(token)}/answers`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }), signal: AbortSignal.timeout(120000),
  }).then(async r => {
    if (!r.ok) throw new ApiError(r.status, (await r.json().catch(() => ({}))).detail || "Could not save");
    return r.json();
  });
export async function uploadPhoto(storytellerId: string, file: File, caption = "", chapterId?: string) {
  const form = new FormData();
  form.append("storyteller_id", storytellerId);
  if (chapterId) form.append("chapter_id", chapterId);
  form.append("caption", caption);
  form.append("file", file);
  return apiJson("/photos", { method: "POST", body: form }, 120000);
}
export const listPhotos = (storytellerId: string) => apiJson(`/photos?storyteller_id=${storytellerId}`);
export async function photoObjectUrl(photoId: string) {
  const r = await apiFetch(`/photos/${photoId}/file`);
  return URL.createObjectURL(await r.blob());
}
export async function originalAudioUrl(chapterId: string) {
  const r = await apiFetch(`/chapters/${chapterId}/original-audio`, {}, 120000);
  return URL.createObjectURL(await r.blob());
}
export const setAudioShare = (chapterId: string, enabled: boolean) =>
  post(`/chapters/${chapterId}/audio-share`, { enabled });
export const reactToChapter = (chapterId: string, kind: string) =>
  post(`/chapters/${chapterId}/reactions`, { kind });
export const getReactions = (chapterId: string) => apiJson(`/chapters/${chapterId}/reactions`);
export const getNotifications = () => apiJson("/notifications");
export const markNotificationsRead = () => post("/notifications/read-all");
export const nextQuestion = (storytellerId: string) =>
  apiJson(`/prompts/next?storyteller_id=${storytellerId}`);

// ---- original answers, transcripts, journey progress
export const getChapterAnswers = (chapterId: string) =>
  apiJson(`/chapters/${chapterId}/answers`, {}, 60000);
export async function answerAudioUrl(chapterId: string, recordingId: string) {
  const r = await apiFetch(`/chapters/${chapterId}/answers/${recordingId}/audio`, {}, 120000);
  return URL.createObjectURL(await r.blob());
}
export const getJourneyProgress = (storytellerId: string) =>
  apiJson(`/storytellers/${storytellerId}/journey`, {}, 60000);
