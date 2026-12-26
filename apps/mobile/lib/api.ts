/** Yaadein API client for mobile — same contract as apps/web/lib/api.ts.
 *  Set EXPO_PUBLIC_API_URL to your deployed backend (or LAN IP in dev). */
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

const BASE =
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra?.apiUrl as string) ||
  "http://localhost:8000";

const TOKEN_KEY = "yaadein_token";
const USER_KEY = "yaadein_user";

export type PublicUser = {
  id: string; email: string; name: string;
  email_verified?: boolean; has_password?: boolean; google_linked?: boolean;
  created_at?: string;
};

export class ApiError extends Error {
  constructor(public status: number, msg: string, public code?: string) { super(msg); }
}

// SecureStore is async; keep a tiny cache so each request doesn't hit keychain.
let cachedToken: string | null | undefined;
export async function getToken(): Promise<string | null> {
  if (cachedToken !== undefined) return cachedToken;
  try { cachedToken = await SecureStore.getItemAsync(TOKEN_KEY); }
  catch { cachedToken = null; }
  return cachedToken;
}
export async function setToken(t: string | null) {
  cachedToken = t;
  try {
    if (t) await SecureStore.setItemAsync(TOKEN_KEY, t);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch { /* best effort */ }
}
export async function getStoredUser(): Promise<PublicUser | null> {
  try {
    const raw = await SecureStore.getItemAsync(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
export async function setStoredUser(user: PublicUser | null) {
  try {
    if (user) await SecureStore.setItemAsync(USER_KEY, JSON.stringify(user));
    else await SecureStore.deleteItemAsync(USER_KEY);
  } catch { /* best effort */ }
}

export const isLoggedIn = async () => Boolean(await getToken());

type AuthListener = (user: PublicUser | null) => void;
const authListeners = new Set<AuthListener>();
export function onAuthChange(fn: AuthListener) {
  authListeners.add(fn);
  return () => { authListeners.delete(fn); };
}
function notifyAuth(user: PublicUser | null) {
  authListeners.forEach(fn => { try { fn(user); } catch { /* listener error */ } });
}

export async function setSession(token: string, user: PublicUser | null) {
  await setToken(token);
  await setStoredUser(user);
  notifyAuth(user);
}
export async function clearSession() {
  await setToken(null);
  await setStoredUser(null);
  notifyAuth(null);
}

async function errorFromResponse(r: Response): Promise<ApiError> {
  let msg = `Request failed (${r.status})`, code: string | undefined;
  try {
    const body = await r.json();
    const detail = body?.detail;
    if (typeof detail === "string") { msg = detail; code = body?.code; }
    else if (detail && typeof detail === "object") {
      msg = detail.message || detail.msg || msg;
      code = detail.code || body?.code;
    }
  } catch { /* keep default message */ }
  return new ApiError(r.status, msg, code);
}

let refreshInFlight: Promise<string | null> | null = null;
/** Single-flight silent refresh using a still-valid token. */
function refreshAccessToken(usedToken: string): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const r = await fetch(`${BASE}/auth/refresh`, {
        method: "POST", headers: { Authorization: `Bearer ${usedToken}` },
      });
      if (!r.ok) {
        if ([400, 401, 403, 404].includes(r.status) && (await getToken()) === usedToken) await clearSession();
        return null;
      }
      const data = await r.json();
      if (!data?.token) return null;
      if ((await getToken()) === usedToken) await setSession(data.token, data.user || await getStoredUser());
      return data.token as string;
    } catch { return null; }
    finally { refreshInFlight = null; }
  })();
  return refreshInFlight;
}

const NO_REFRESH_PATHS = new Set([
  "/auth/login", "/auth/register", "/auth/google", "/auth/google/link",
  "/auth/forgot-password", "/auth/reset-password", "/auth/logout", "/auth/refresh",
]);

export async function apiJson<T = any>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const token = await getToken();
  const r = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  if (r.status === 401 && token && (await getToken()) === token && !NO_REFRESH_PATHS.has(path)) {
    if (!retried) {
      const fresh = await refreshAccessToken(token);
      if (fresh) return apiJson<T>(path, init, true);
    } else if ((await getToken()) === token) {
      await clearSession();
    }
  }
  if (!r.ok) throw await errorFromResponse(r);
  return r.json();
}

const post = (path: string, body?: unknown) =>
  apiJson(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

async function persistAuth(r: { token: string; user: PublicUser }) {
  await setSession(r.token, r.user);
  return r.user;
}

export async function login(email: string, password: string) {
  const r = await post("/auth/login", { email, password });
  return persistAuth(r);
}
export async function register(email: string, password: string, name = "") {
  const r = await post("/auth/register", { email, password, name });
  return persistAuth(r);
}
export async function me(): Promise<PublicUser | null> {
  if (!(await getToken())) return null;
  try {
    const user = await apiJson<PublicUser>("/auth/me");
    await setStoredUser(user);
    return user;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      if (await getToken()) await clearSession();
      return null;
    }
    throw e;
  }
}
export async function logout() {
  const token = await getToken();
  await clearSession();
  if (token) {
    // Best-effort server-side revocation (bumps token version for all devices).
    fetch(`${BASE}/auth/logout`, {
      method: "POST", headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }
}

export const getPrompts = (language = "en") =>
  apiJson(`/prompts?language=${encodeURIComponent(language)}`);
export const getCustomPrompts = (language = "en") =>
  apiJson(`/prompts/mine?language=${encodeURIComponent(language)}`);
export const createCustomPrompt = (body: {
  question: string; stage: string; question_hi?: string; language?: string;
}) => post("/prompts/mine", body);
export const updateCustomPrompt = (id: string, body: {
  question?: string; stage?: string; question_hi?: string; language?: string;
}) => apiJson(`/prompts/mine/${encodeURIComponent(id)}`, {
  method: "PATCH", body: JSON.stringify(body),
});
export const deleteCustomPrompt = (id: string) =>
  apiJson(`/prompts/mine/${encodeURIComponent(id)}`, { method: "DELETE" });
export const getJourneyProgress = (storytellerId: string) =>
  apiJson(`/storytellers/${encodeURIComponent(storytellerId)}/journey`);
export const getStorytellers = () => apiJson("/storytellers");
export async function ensureStoryteller(name = "") {
  const user = await getStoredUser();
  return apiJson("/storytellers/ensure", {
    method: "POST",
    body: JSON.stringify({
      display_name: name || user?.name || "",
      relation: "self", language: "en",
    }),
  });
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
