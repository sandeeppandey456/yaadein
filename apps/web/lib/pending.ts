/** Pending recordings: logged-out or offline recordings are never lost.
 *  Rows are scoped by ownerId (account) so one person's recording can never
 *  be auto-uploaded into the next person's account on a shared device. */
export type PendingRecording = {
  id: string;
  blob: Blob;
  question: string;
  promptId?: string;
  familyQuestionId?: string;
  chapterId?: string;
  storytellerId?: string;
  /** null/undefined = recorded while logged out; claimed by the first account that logs in. */
  ownerId?: string | null;
  /** Stable idempotency key sent to the backend so retries never duplicate. */
  clientId?: string;
  /** Set after upload succeeds so a retry resumes at transcription/chapter. */
  storedRecordingId?: string;
  status?: "pending" | "uploading";
  claimedAt?: number;
  createdAt: number;
};

const DB_NAME = "yaadein", STORE = "pending-recordings";

function newId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return (crypto as any).randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function savePending(rec: Omit<PendingRecording, "id" | "createdAt" | "status">) {
  if (typeof indexedDB === "undefined") return null;
  const row: PendingRecording = {
    ...rec,
    clientId: rec.clientId || newId(),
    ownerId: rec.ownerId ?? null,
    status: "pending",
    id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };
  await tx("readwrite", s => s.put(row));
  return row;
}

export async function listPending(): Promise<PendingRecording[]> {
  if (typeof indexedDB === "undefined") return [];
  try {
    const rows = (await tx("readonly", s => s.getAll())) || [];
    return (rows as PendingRecording[]).sort((a, b) => a.createdAt - b.createdAt);
  } catch { return []; }
}

/** Pending recordings that belong to this account or were recorded logged-out. */
export async function listPendingForUser(userId: string): Promise<PendingRecording[]> {
  return (await listPending()).filter(r => r.ownerId == null || r.ownerId === userId);
}

/** Pending recordings explicitly owned by a different account on this device. */
export async function listPendingForOtherUsers(userId: string): Promise<PendingRecording[]> {
  return (await listPending()).filter(r => r.ownerId != null && r.ownerId !== userId);
}

/** Atomically claim a row so two tabs don't upload the same recording twice. */
export async function claimPending(id: string): Promise<PendingRecording | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, "readwrite");
      const store = t.objectStore(STORE);
      const get = store.get(id);
      get.onerror = () => reject(get.error);
      get.onsuccess = () => {
        const row = get.result as PendingRecording | undefined;
        if (!row) { resolve(null); return; }
        const fresh = row.status === "uploading" && row.claimedAt &&
          Date.now() - row.claimedAt < 120_000;
        if (fresh) { resolve(null); return; }
        const claimed = { ...row, status: "uploading" as const, claimedAt: Date.now() };
        const put = store.put(claimed);
        put.onerror = () => reject(put.error);
        put.onsuccess = () => resolve(claimed);
      };
      t.onerror = () => reject(t.error);
    });
  } catch { return null; }
}

export async function updatePending(id: string, patch: Partial<PendingRecording>) {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction(STORE, "readwrite");
      const store = t.objectStore(STORE);
      const get = store.get(id);
      get.onerror = () => reject(get.error);
      get.onsuccess = () => {
        const row = get.result as PendingRecording | undefined;
        if (!row) { resolve(); return; }
        const put = store.put({ ...row, ...patch });
        put.onerror = () => reject(put.error);
        put.onsuccess = () => resolve();
      };
      t.onerror = () => reject(t.error);
    });
  } catch { /* best effort */ }
}

export async function releasePending(id: string) {
  await updatePending(id, { status: "pending", claimedAt: 0 });
}

export async function markPendingUploaded(id: string, recordingId: string) {
  await updatePending(id, { storedRecordingId: recordingId });
}

export async function deletePending(id: string) {
  try { await tx("readwrite", s => s.delete(id)); } catch { /* already gone */ }
}
export async function hasPending() { return (await listPending()).length > 0; }
