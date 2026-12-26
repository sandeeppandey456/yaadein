/** API client with auth, silent refresh, and graceful demo fallback:
 *  if the backend is unreachable or the user is not logged in, the UI keeps
 *  working with seeded demo data. */
import { DEMO_PROMPTS, DEMO_CHAPTERS } from "./demo";

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
export { BASE as API_BASE };

const TOKEN_KEY = "yaadein_token";
const USER_KEY = "yaadein_user";

export type PublicUser = {
  id: string; email: string; name: string;
  email_verified?: boolean; has_password?: boolean; google_linked?: boolean;
  created_at?: string;
};

export const getToken = () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY));
export const getStoredUser = (): PublicUser | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
};
export const setStoredUser = (user: PublicUser | null) => {
  if (typeof window === "undefined") return;
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  else localStorage.removeItem(USER_KEY);
};

const tokenListeners = new Set<(t: string | null) => void>();
export const onTokenChange = (fn: (t: string | null) => void) => {
  tokenListeners.add(fn); return () => { tokenListeners.delete(fn); };
};
const notifyToken = (t: string | null) => {
  tokenListeners.forEach(fn => { try { fn(t); } catch { /* listener error */ } });
};
export const setToken = (t: string | null) => {
  if (typeof window === "undefined") return;
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); }
  notifyToken(t);
};
export const setSession = (token: string, user: PublicUser | null) => {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, token);
  if (user) setStoredUser(user);
  notifyToken(token);
};
export const clearSession = (expired = false) => {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  notifyToken(null);
  if (expired) window.dispatchEvent(new CustomEvent("yaadein:session-expired"));
};
export const isLoggedIn = () => Boolean(getToken());

export function tokenExpiry(token: string | null): number | null {
  if (!token) return null;
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const data = JSON.parse(atob(part + "=".repeat((4 - part.length % 4) % 4)));
    return typeof data.exp === "number" ? data.exp * 1000 : null;
  } catch { return null; }
}

/** Only allow internal relative redirect targets ("/dashboard"), never "//evil.com". */
export function safeNextPath(next: string | null | undefined, fallback = "/dashboard") {
  if (!next || typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next;
}

export class ApiError extends Error {
  constructor(public status: number, msg: string, public code?: string) { super(msg); }
}

function errorFromBody(body: any, status: number) {
  const detail = body?.detail;
  if (typeof detail === "string") return { msg: detail, code: body?.code as string | undefined };
  if (detail && typeof detail === "object") {
    return { msg: detail.message || detail.msg || `Request failed (${status})`,
             code: detail.code || body?.code };
  }
  return { msg: `Request failed (${status})`, code: undefined };
}

let refreshInFlight: { token: string; promise: Promise<string | null> } | null = null;
/** Single-flight silent refresh using a still-valid token. Keyed by token so
 *  an old request's refresh can never be reused for a fresh login session. */
export function refreshAccessToken(usedToken?: string | null): Promise<string | null> {
  const token = usedToken || getToken();
  if (!token) return Promise.resolve(null);
  if (refreshInFlight?.token === token) return refreshInFlight.promise;
  const promise = (async () => {
    try {
      const r = await fetch(`${BASE}/auth/refresh`, {
        method: "POST", signal: AbortSignal.timeout(15000),
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) {
        // The server rejected the session itself (expired past grace, deleted
        // account, logged out elsewhere, password reset, or an old backend
        // without /auth/refresh). A 5xx/429 or network error is different.
        const rejected = [400, 401, 403, 404].includes(r.status);
        if (rejected && getToken() === token) clearSession(true);
        return null;
      }
      const data = await r.json();
      if (!data?.token) return null;
      if (getToken() === token) setSession(data.token, data.user || getStoredUser());
      return data.token as string;
    } catch { return null; }
  })().finally(() => { if (refreshInFlight?.promise === promise) refreshInFlight = null; });
  refreshInFlight = { token, promise };
  return promise;
}

const NO_REFRESH_PATHS = new Set([
  "/auth/login", "/auth/register", "/auth/google", "/auth/google/link",
  "/auth/forgot-password", "/auth/reset-password", "/auth/logout", "/auth/refresh",
]);

export async function apiFetch(path: string, init: RequestInit = {}, timeoutMs = 30000, retried = false) {
  const token = getToken();
  let r: Response;
  try {
    r = await fetch(`${BASE}${path}`, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers || {}),
      },
    });
  } catch (e: any) {
    const timedOut = e?.name === "TimeoutError" || e?.name === "AbortError";
    throw new ApiError(0, timedOut ? "The server took too long to respond. Please try again."
                                    : "Could not reach the Yaadein server. Please check your connection.");
  }
  if (r.status === 401 && token && getToken() === token && !NO_REFRESH_PATHS.has(path)) {
    // Only JWT-shaped tokens can be refreshed; malformed/opaque tokens are
    // treated as dead immediately. A recent expiry can still slide forward
    // within the backend's refresh grace window. A failed refresh due to a
    // network blip keeps the session; refreshAccessToken clears it on a real
    // 400/401 rejection, and a 401 after a successful refresh is fatal.
    const refreshable = tokenExpiry(token) !== null;
    if (!retried && refreshable) {
      const fresh = await refreshAccessToken(token);
      if (fresh) return apiFetch(path, init, timeoutMs, true);
    } else if (getToken() === token) {
      clearSession(true);
    }
  }
  if (!r.ok) {
    let parsed: { msg: string; code?: string } = { msg: `Request failed (${r.status})` };
    try { parsed = errorFromBody(await r.json(), r.status); } catch { /* keep default */ }
    throw new ApiError(r.status, parsed.msg, parsed.code);
  }
  return r;
}
export async function apiJson(path: string, init: RequestInit = {}, timeoutMs?: number) {
  return (await apiFetch(path, init, timeoutMs)).json();
}
const post = (path: string, body?: unknown) =>
  apiJson(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
const patch = (path: string, body: unknown) =>
  apiJson(path, { method: "PATCH", body: JSON.stringify(body) });

async function tryFetch(path: string, init?: RequestInit) {
  try { return await apiJson(path, init, 8000); } catch { return null; }
}

// ---- auth
function persistAuth(r: { token: string; user: PublicUser }) {
  setSession(r.token, r.user);
  return r.user;
}
export async function register(email: string, password: string, name: string) {
  const r = await post("/auth/register", { email, password, name });
  return persistAuth(r);
}
export async function login(email: string, password: string) {
  const r = await post("/auth/login", { email, password });
  return persistAuth(r);
}
export async function googleLogin(credential: string) {
  const r = await post("/auth/google", { credential });
  return persistAuth(r);
}
export async function linkGoogle(credential: string) {
  const user = await post("/auth/google/link", { credential });
  setStoredUser(user);
  return user as PublicUser;
}
export async function unlinkGoogle() {
  const user = await post("/auth/google/unlink");
  setStoredUser(user);
  return user as PublicUser;
}
export async function me(): Promise<PublicUser | null> {
  if (!isLoggedIn()) return null;
  const user = await apiJson("/auth/me", {}, 15000) as PublicUser;
  setStoredUser(user);
  return user;
}
export async function refreshSession() {
  if (!isLoggedIn()) return null;
  const r = await post("/auth/refresh");
  return persistAuth(r);
}
export function logout() {
  const token = getToken();
  clearSession(false);
  if (token) {
    fetch(`${BASE}/auth/logout`, { method: "POST",
      headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  }
}
export async function updateProfile(name: string) {
  const user = await patch("/auth/me", { name }) as PublicUser;
  setStoredUser(user); return user;
}
export async function setPassword(password: string, current_password?: string) {
  const r = await post("/auth/set-password", { password, current_password });
  return persistAuth(r);
}
export async function forgotPassword(email: string) {
  return post("/auth/forgot-password", { email }) as Promise<{ ok: boolean; message: string; dev_reset_url?: string }>;
}
export async function resetPassword(token: string, password: string) {
  const r = await post("/auth/reset-password", { token, password });
  return persistAuth(r);
}
export async function verifyEmail(token: string) {
  return post("/auth/verify-email", { token }) as Promise<PublicUser>;
}
export async function resendVerification() {
  return post("/auth/resend-verification") as Promise<{ ok: boolean; already_verified?: boolean;
    delivery?: string; verification_url?: string }>;
}

// ---- story flow
export const getStorytellers = () => apiJson("/storytellers");
export const createStoryteller = (display_name: string, language = "en", relation = "self") =>
  post("/storytellers", { display_name, language, relation });
export async function ensureStoryteller(name = "", language = "en") {
  const user = getStoredUser();
  return post("/storytellers/ensure", {
    display_name: name || user?.name || "",
    relation: "self", language,
  });
}
export const updateStoryteller = (id: string, body: { display_name?: string; relation?: string; language?: string; birth_year?: number }) =>
  patch(`/storytellers/${id}`, body);

export type UploadOpts = { familyQuestionId?: string; clientId?: string };
export async function uploadRecording(storytellerId: string, blob: Blob, promptId?: string, opts: UploadOpts = {}) {
  const form = new FormData();
  form.append("storyteller_id", storytellerId);
  if (promptId) form.append("prompt_id", promptId);
  if (opts.familyQuestionId) form.append("family_question_id", opts.familyQuestionId);
  if (opts.clientId) form.append("client_id", opts.clientId);
  form.append("file", blob, blob.type.includes("mp4") ? "story.m4a" : "story.webm");
  return apiJson("/recordings", { method: "POST", body: form }, 120000);
}

export type FlushResult = { chapters: any[]; errors: string[]; remaining: number };
const flushInFlight = new Map<string, Promise<FlushResult>>();
/** Upload recordings saved while logged out/offline. Concurrent calls for the
 *  same account share one run; a different account gets its own run. Failures
 *  are reported and stay pending for retry. Rows are scoped by user id and
 *  claimed atomically so retries/tabs never duplicate uploads. */
export function flushPendingRecordings(
  userId: string | null | undefined,
  onProgress?: (msg: string) => void): Promise<FlushResult> {
  if (!userId || !isLoggedIn()) return Promise.resolve({ chapters: [], errors: [], remaining: 0 });
  const uid = userId;
  const existingRun = flushInFlight.get(uid);
  if (existingRun) return existingRun;
  const run = (async (): Promise<FlushResult> => {
    const {
      listPendingForUser, claimPending, updatePending, releasePending,
      markPendingUploaded, deletePending,
    } = await import("./pending");
    const pending = await listPendingForUser(uid);
    const chapters: any[] = []; const errors: string[] = [];
    for (const [i, item] of pending.entries()) {
      const rec = await claimPending(item.id);
      if (!rec) continue; // another tab/run is handling it
      try {
        // Bind anonymous (logged-out) recordings to the account that claims them.
        if (rec.ownerId !== uid) await updatePending(rec.id, { ownerId: uid });
        onProgress?.(`Uploading saved recording ${i + 1} of ${pending.length}…`);
        let storytellerId = rec.storytellerId;
        if (!storytellerId) {
          const st = await ensureStoryteller();
          storytellerId = st.id;
          await updatePending(rec.id, { storytellerId });
        }
        let recordingId = rec.storedRecordingId;
        if (!recordingId) {
          const up = await uploadRecording(storytellerId!, rec.blob, rec.promptId, {
            familyQuestionId: rec.familyQuestionId,
            clientId: rec.clientId || rec.id,
          });
          recordingId = up.id;
          await markPendingUploaded(rec.id, recordingId!);
        }
        onProgress?.("Transcribing your saved recording…");
        await transcribe(recordingId!);
        onProgress?.("Writing your chapter…");
        const ch = rec.chapterId
          ? await appendChapterRecording(rec.chapterId, recordingId!, "Additional answer, recorded later — weave in the new details.")
          : await chapterFromRecording(recordingId!);
        chapters.push(ch);
        await deletePending(rec.id);
      } catch (e: any) {
        await releasePending(rec.id);
        errors.push(e?.message || "Upload failed");
      }
    }
    return { chapters, errors, remaining: (await listPendingForUser(uid)).length };
  })().finally(() => { flushInFlight.delete(uid); });
  flushInFlight.set(uid, run);
  return run;
}
export const transcribe = (recordingId: string) => post(`/recordings/${recordingId}/transcribe`);
export const chapterFromRecording = (recordingId: string) =>
  apiJson(`/chapters/from-recording/${recordingId}`, { method: "POST" }, 180000);
export const followups = (transcript: string, prompt_question: string) =>
  post("/prompts/followups", { transcript, prompt_question });

// ---- prompts / languages (demo fallback)
const langQuery = (language?: string) => language ? `?language=${encodeURIComponent(language)}` : "";
export async function getPrompts(language?: string) {
  return (await tryFetch(`/prompts${langQuery(language)}`)) ?? DEMO_PROMPTS;
}
export const getCustomPrompts = (language?: string) =>
  apiJson(`/prompts/mine${langQuery(language)}`, {}, 20000) as Promise<any[]>;
export const createCustomPrompt = (body: { question: string; stage: string; question_hi?: string; language?: string }) =>
  post("/prompts/mine", body) as Promise<any>;
export const updateCustomPrompt = (id: string, body: { question?: string; stage?: string; question_hi?: string; language?: string }) =>
  patch(`/prompts/mine/${encodeURIComponent(id)}`, body) as Promise<any>;
export const deleteCustomPrompt = (id: string) =>
  apiJson(`/prompts/mine/${encodeURIComponent(id)}`, { method: "DELETE" }) as Promise<{ deleted: boolean }>;
const withBody = (rows: any[]) =>
  rows.map((c: any) => ({ ...c, body: String(c.body_markdown || "").split("\n\n").filter(Boolean) }));
/** Real chapters only. Logged in: never silently substitute demo chapters. */
export async function getChapters(storytellerId?: string) {
  if (!isLoggedIn()) return DEMO_CHAPTERS;
  if (!storytellerId) return getAllMyChapters();
  return withBody(await apiJson(`/chapters?storyteller_id=${storytellerId}`, {}, 60000));
}
/** Chapters across ALL of the user's storytellers. */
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

// ---- provider settings + voice profile (persisted per account)
export const getProviderCatalogue = () => apiJson("/providers");
export const getProviderPrefs = () => apiJson("/settings/providers");
export const saveProviderPrefs = (body: { llm_provider: string; llm_model?: string; transcription_provider: string; tts_provider: string }) =>
  apiJson("/settings/providers", { method: "PUT", body: JSON.stringify(body) });
export const getConsentText = () => apiJson("/voice/consent-text");
export const getVoiceProfile = (storytellerId: string) =>
  apiJson(`/voice/profile?storyteller_id=${storytellerId}`);
export const enrolVoice = (body: { storyteller_id: string; consent_given: boolean;
  consent_text_version?: string; sample_recording_ids?: string[] }) =>
  post("/voice/enrol", body);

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
