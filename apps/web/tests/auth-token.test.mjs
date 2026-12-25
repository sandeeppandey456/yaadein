// Regression: a stale pre-login request returning 401 must NOT wipe the
// fresh token stored by Google/email login (nav showed logged-in while
// the recorder saw no token and stranded the recording in IndexedDB).
// Run: node tests/auth-token.test.mjs  (compiles lib/api.ts on the fly)
import { execSync } from "node:child_process";
import assert from "node:assert";
execSync("npx tsc lib/api.ts lib/demo.ts --outDir /tmp/yaadein-test --module commonjs --target es2022 --moduleResolution node --skipLibCheck", { stdio: "inherit" });
globalThis.window = globalThis;
const store = new Map();
globalThis.localStorage = { getItem: k => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
let resolveFetch;
globalThis.fetch = () => new Promise(r => { resolveFetch = r; });
const api = (await import("/tmp/yaadein-test/api.js")).default ?? await import("/tmp/yaadein-test/api.js");
// request started with OLD token, login stores NEW token, then old req 401s
api.setToken("old-token");
const inflight = api.apiFetch("/storytellers").catch(e => e);
api.setToken("new-google-token");
resolveFetch({ ok: false, status: 401, json: async () => ({ detail: "expired" }) });
await inflight;
assert.equal(api.getToken(), "new-google-token", "stale 401 wiped fresh login token");
assert.equal(api.isLoggedIn(), true);
// a 401 for the CURRENT token still clears it (real expiry)
const inflight2 = api.apiFetch("/storytellers").catch(e => e);
resolveFetch({ ok: false, status: 401, json: async () => ({ detail: "expired" }) });
await inflight2;
assert.equal(api.getToken(), null, "current-token 401 should clear session");
// token change listeners fire (auth provider sync)
let seen = []; const off = api.onTokenChange(t => seen.push(t));
api.setToken("tok3"); api.setToken(null); off();
assert.deepEqual(seen, ["tok3", null]);

// A JWT-shaped stale token (e.g. user deleted / DB reset -> "User not found")
// must be cleared when /auth/me 401s and refresh is also rejected.
function fakeJwt() {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    sub: "deleted-user", exp: Math.floor(Date.now() / 1000) + 3600, typ: "access",
  })}.sig`;
}
let expiredEvents = 0;
const origDispatch = globalThis.dispatchEvent;
globalThis.dispatchEvent = e => { if (e?.type === "yaadein:session-expired") expiredEvents++; return true; };
for (const refreshStatus of [401, 404]) {
  const stale = fakeJwt();
  api.setToken(stale);
  globalThis.fetch = async url => {
    const status = String(url).endsWith("/auth/refresh") ? refreshStatus : 401;
    return { ok: false, status, json: async () => ({ detail: "Session expired" }) };
  };
  const err = await api.apiFetch("/storytellers").catch(e => e);
  assert.equal(err.status, 401);
  assert.equal(api.getToken(), null, `refresh ${refreshStatus} should clear stale token`);
}
assert.equal(expiredEvents, 2, "each rejected stale session should notify the UI once");
globalThis.dispatchEvent = origDispatch;
console.log("auth-token tests passed");
