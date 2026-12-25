import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from "react";
import {
  getStoredUser, getToken, me, logout as apiLogout, onAuthChange, type PublicUser,
} from "./api";

type AuthCtxValue = {
  user: PublicUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthCtx = createContext<AuthCtxValue>({
  user: null, loading: true, refresh: async () => {}, logout: async () => {},
});
export const useAuth = () => useContext(AuthCtx);

/** Single source of truth for sign-in state on mobile: restores the cached
 *  user + validates the token with /auth/me, keeps the cached identity during
 *  network hiccups, and clears it on logout/401. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const cached = await getStoredUser();
      if (cached) setUser(cached);
      if (!(await getToken())) { setUser(null); return; }
      try {
        const u = await me();
        if (u) setUser(u);
        else setUser(null);
      } catch {
        // Network hiccup: keep the cached identity, like the web client.
        if (cached) setUser(cached);
      }
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const cached = await getStoredUser();
      if (active && cached) setUser(cached);
      await refresh();
    })();
    const off = onAuthChange(u => { if (active) setUser(u); });
    return () => { active = false; off(); };
  }, [refresh]);

  const logout = useCallback(async () => {
    await apiLogout();
    setUser(null);
  }, []);

  return <AuthCtx.Provider value={{ user, loading, refresh, logout }}>{children}</AuthCtx.Provider>;
}
