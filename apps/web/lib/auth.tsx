"use client";
import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { me, logout as apiLogout, isLoggedIn, flushPendingRecordings } from "./api";

type User = { id: string; email: string; name: string } | null;
const Ctx = createContext<{ user: User; refresh: () => Promise<void>; logout: () => void }>({
  user: null, refresh: async () => {}, logout: () => {},
});
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User>(null);
  async function refresh() { setUser(isLoggedIn() ? await me() : null); if (isLoggedIn()) flushPendingRecordings().catch(() => []); }
  useEffect(() => { refresh(); }, []);
  return (
    <Ctx.Provider value={{ user, refresh, logout: () => { apiLogout(); setUser(null); } }}>
      {children}
    </Ctx.Provider>
  );
}
