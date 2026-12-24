/** Pending demo recordings: a logged-out recording must never be lost.
 *  The audio blob + question are kept in IndexedDB on this device and
 *  auto-uploaded ( -> transcript -> chapter) right after login/register. */
export type PendingRecording = {
  id: string; blob: Blob; question: string; promptId?: string;
  familyQuestionId?: string; createdAt: number;
};

const DB_NAME = "yaadein", STORE = "pending-recordings";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function savePending(rec: Omit<PendingRecording, "id" | "createdAt">) {
  if (typeof indexedDB === "undefined") return null;
  const row: PendingRecording = { ...rec, id: `pending-${Date.now()}`, createdAt: Date.now() };
  await tx("readwrite", s => s.put(row));
  return row;
}
export async function listPending(): Promise<PendingRecording[]> {
  if (typeof indexedDB === "undefined") return [];
  try { return (await tx("readonly", s => s.getAll())) || []; } catch { return []; }
}
export async function deletePending(id: string) {
  try { await tx("readwrite", s => s.delete(id)); } catch { /* already gone */ }
}
export async function hasPending() { return (await listPending()).length > 0; }
