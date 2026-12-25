"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { me, logout as apiLogout, isLoggedIn, onTokenChange } from "./api";

type User = { id: string; email: string; name: string } | null;
const Ctx = createContext<{ user: User; loading: boolean; refresh: () => Promise<void>; logout: () => void }>({
  user: null, loading: true, refresh: async () => {}, logout: () => {},
});
export const useAuth = () => useContext(Ctx);

/** Single source of truth for login state. Google and email login both
 *  store the same yaadein_token; this provider stays in sync with that
 *  token (login, logout, 401-expiry, other tabs) so the nav can never
 *  show "logged in" while the recorder sees no token — the exact
 *  mismatch that stranded a recording in IndexedDB. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const my = ++seq.current;
    if (!isLoggedIn()) { setUser(null); setLoading(false); return; }
    const u = await me();
    if (my !== seq.current) return; // a newer auth change superseded us
    setUser(u); setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    const off = onTokenChange(t => {
      if (!t) { seq.current++; setUser(null); setLoading(false); }
      else refresh();
    });
    const onStorage = (e: StorageEvent) => {
      if (e.key === "yaadein_token") refresh();
    };
    window.addEventListener("storage", onStorage);
    return () => { off(); window.removeEventListener("storage", onStorage); };
  }, [refresh]);

  return (
    <Ctx.Provider value={{ user, loading, refresh,
      logout: () => { apiLogout(); setUser(null); } }}>
      {children}
    </Ctx.Provider>
  );
}
