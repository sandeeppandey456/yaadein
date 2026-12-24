/** API client with graceful demo fallback: if the backend is unreachable,
 *  the UI keeps working with seeded demo data. */
import { DEMO_PROMPTS, DEMO_CHAPTERS } from "./demo";

const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

async function tryFetch(path: string, init?: RequestInit) {
  try {
    const r = await fetch(`${BASE}${path}`, { ...init, signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error(String(r.status));
    return await r.json();
  } catch { return null; }
}

export async function getPrompts() {
  return (await tryFetch("/prompts")) ?? DEMO_PROMPTS;
}
export async function getChapters() {
  // Demo mode: no auth session yet, show the seeded book.
  return DEMO_CHAPTERS;
}
export async function backendHealth() {
  return tryFetch("/health");
}
export { BASE as API_BASE };
