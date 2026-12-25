"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from "react";
import {
  me, logout as apiLogout, isLoggedIn, onTokenChange, getStoredUser, getToken,
  tokenExpiry, refreshAccessToken, setStoredUser, clearSession, type PublicUser,
} from "./api";

type User = PublicUser | null;
const Ctx = createContext<{
  user: User; loading: boolean; sessionExpired: boolean;
  dismissSessionExpired: () => void;
  refresh: () => Promise<void>; logout: () => void;
}>({
  user: null, loading: true, sessionExpired: false, dismissSessionExpired: () => {},
  refresh: async () => {}, logout: () => {},
});
export const useAuth = () => useContext(Ctx);

/** Single source of truth for login state. Google and email login both
 *  store the same token+user; this provider stays in sync with that token
 *  (login, logout, expiry, other tabs), keeps the cached user during a
 *  network hiccup instead of flashing "logged out", and silently refreshes
 *  before the 30-day token expires. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User>(() =>
    (typeof window !== "undefined" && isLoggedIn() ? getStoredUser() : null));
  const [loading, setLoading] = useState(() =>
    (typeof window !== "undefined" && Boolean(isLoggedIn()) && !getStoredUser()));
  const [sessionExpired, setSessionExpired] = useState(false);
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const my = ++seq.current;
    if (!isLoggedIn()) { setUser(null); setLoading(false); return; }
    if (!getStoredUser()) setLoading(true);
    try {
      const u = await me();
      if (my !== seq.current) return;
      if (u) { setUser(u); setSessionExpired(false); }
      else setUser(null);
    } catch (e: any) {
      if (my !== seq.current) return;
      if (e?.status === 401) {
        // The server rejected this session (e.g. stale token for a user that
        // no longer exists). Clear it so the recorder doesn't keep retrying
        // and the pending recording waits cleanly for the next login.
        if (getToken()) clearSession(true);
        else setStoredUser(null);
        setUser(null);
      } else {
        // Network/timeout: keep cached identity rather than pretending to be logged out.
        const cached = getStoredUser();
        setUser(cached);
      }
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const off = onTokenChange(t => {
      if (!t) { seq.current++; setUser(null); setLoading(false); return; }
      setSessionExpired(false);
      refresh();
    });
    const onStorage = (e: StorageEvent) => {
      if (e.key === "yaadein_token" || e.key === "yaadein_user") {
        if (!isLoggedIn()) { seq.current++; setUser(null); setLoading(false); }
        else refresh();
      }
    };
    const onExpired = () => { seq.current++; setUser(null); setLoading(false); setSessionExpired(true); };
    const onOnline = () => { if (isLoggedIn()) refresh(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", onOnline);
    window.addEventListener("yaadein:session-expired", onExpired);
    return () => {
      off(); window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("yaadein:session-expired", onExpired);
    };
  }, [refresh]);

  // Proactive silent refresh: schedule before expiry (re-checking at most
  // every 12h because a 30-day token outlives the setTimeout limit), refresh
  // when the tab returns after being away, and retry gently when offline.
  useEffect(() => {
    if (!user) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const schedule = (overrideDelay?: number) => {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      if (overrideDelay != null) {
        timer = setTimeout(() => schedule(), overrideDelay);
        return;
      }
      const exp = tokenExpiry(getToken());
      if (!exp) return;
      const untilExpiry = exp - Date.now();
      if (untilExpiry <= 0) {
        timer = setTimeout(async () => {
          const fresh = await refreshAccessToken();
          if (!cancelled) schedule(fresh ? undefined : 5 * 60_000);
        }, 0);
        return;
      }
      // Refresh a little before expiry (up to 12h early, ~20% of short tokens).
      const lead = Math.min(12 * 3600_000, Math.max(60_000, untilExpiry * 0.2));
      const untilRefresh = untilExpiry - lead;
      if (untilRefresh <= 0) {
        timer = setTimeout(async () => {
          const fresh = await refreshAccessToken();
          if (!cancelled) schedule(fresh ? undefined : 5 * 60_000);
        }, 0);
        return;
      }
      timer = setTimeout(async () => {
        if (cancelled) return;
        const expNow = tokenExpiry(getToken());
        if (expNow && expNow - Date.now() <= lead) {
          const fresh = await refreshAccessToken();
          if (!cancelled) schedule(fresh ? undefined : 5 * 60_000);
        } else {
          schedule();
        }
      }, Math.min(untilRefresh, 12 * 3600_000));
    };
    schedule();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const exp = tokenExpiry(getToken());
      if (!exp) return;
      const remaining = exp - Date.now();
      if (remaining <= 24 * 3600_000) {
        refreshAccessToken().then(fresh => { if (!cancelled) schedule(fresh ? undefined : 5 * 60_000); })
          .catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [user]);

  const logout = useCallback(() => {
    apiLogout();
    setUser(null);
    setStoredUser(null);
  }, []);

  return (
    <Ctx.Provider value={{
      user, loading, sessionExpired,
      dismissSessionExpired: () => setSessionExpired(false),
      refresh,
      logout,
    }}>
      {children}
    </Ctx.Provider>
  );
}
