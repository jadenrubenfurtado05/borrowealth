import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, tokenStore } from "./api.js";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) { setUser(null); setReady(true); return; }
    try { setUser((await api("/auth/me")).user); } catch { setUser(null); } finally { setReady(true); }
  }, []);

  useEffect(() => {
    refresh();
    const onLogout = () => setUser(null);
    window.addEventListener("bw:logout", onLogout);
    return () => window.removeEventListener("bw:logout", onLogout);
  }, [refresh]);

  const finish = (data) => { tokenStore.set(data.token); setUser(data.user); return data.user; };
  const login = async (email, password) => finish(await api("/auth/login", { method: "POST", body: { email, password } }));
  const adminLogin = async (email, password) => finish(await api("/auth/admin/login", { method: "POST", body: { email, password } }));
  const register = async (form) => finish(await api("/auth/register", { method: "POST", body: form }));
  const logout = () => { tokenStore.set(null); setUser(null); };

  return <Ctx.Provider value={{ user, ready, login, adminLogin, register, logout, refresh, setUser }}>{children}</Ctx.Provider>;
}
