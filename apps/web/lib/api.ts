/** API client with auth + graceful demo fallback: if the backend is
 *  unreachable or the user is not logged in, the UI keeps working with
 *  seeded demo data. */
import { DEMO_PROMPTS, DEMO_CHAPTERS } from "./demo";

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
export { BASE as API_BASE };

const TOKEN_KEY = "yaadein_token";
export const getToken = () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY));
export const setToken = (t: string | null) => {
  if (typeof window === "undefined") return;
  if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY);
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
    if (r.status === 401) setToken(null);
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
export async function uploadRecording(storytellerId: string, blob: Blob) {
  const form = new FormData();
  form.append("storyteller_id", storytellerId);
  form.append("file", blob, "story.webm");
  return apiJson("/recordings", { method: "POST", body: form }, 120000);
}
export const transcribe = (recordingId: string) => post(`/recordings/${recordingId}/transcribe`);
export const chapterFromRecording = (recordingId: string) => post(`/chapters/from-recording/${recordingId}`);
export const followups = (transcript: string, prompt_question: string) =>
  post("/prompts/followups", { transcript, prompt_question });

// ---- prompts / languages (demo fallback)
export async function getPrompts(language?: string) {
  const q = language ? `?language=${language}` : "";
  return (await tryFetch(`/prompts${q}`)) ?? DEMO_PROMPTS;
}
export async function getChapters(storytellerId?: string) {
  if (isLoggedIn() && storytellerId) {
    const rows = await tryFetch(`/chapters?storyteller_id=${storytellerId}`);
    if (rows) return rows.map((c: any) => ({ ...c, body: String(c.body_markdown || "").split("\n\n") }));
  }
  return DEMO_CHAPTERS;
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
export const getChapterVersions = (id: string) => apiJson(`/chapters/${id}/versions`);
export const restoreChapterVersion = (id: string, version: number) =>
  post(`/chapters/${id}/versions/${version}/restore`);
