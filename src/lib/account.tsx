"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "./api";

export interface Account { name: string; email: string | null; phone: string | null; address: string | null; role?: string }

interface Ctx {
  /** undefined — ещё грузится, null — не вошёл */
  account: Account | null | undefined;
  setAccount: (a: Account | null) => void;
  /** Перечитать профиль после входа. */
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AccountCtx = createContext<Ctx | null>(null);

/** Сессия покупателя (вход через Firebase: Google или SMS). */
export function AccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const refresh = useCallback(async () => {
    try { setAccount((await api<{ customer: Account | null }>("/api/account/me")).customer); } catch { setAccount(null); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const logout = useCallback(async () => {
    await api("/api/account/logout", { method: "POST", body: {} }).catch(() => {});
    (await import("./firebase-client")).signOutClient();
    setAccount(null);
  }, []);
  const value = useMemo(() => ({ account, setAccount, refresh, logout }), [account, refresh, logout]);
  return <AccountCtx.Provider value={value}>{children}</AccountCtx.Provider>;
}

export function useAccount() {
  const c = useContext(AccountCtx);
  if (!c) throw new Error("useAccount вне AccountProvider");
  return c;
}

export const initials = (a: Account) => (a.name.trim() || a.email || a.phone || "?").split(/[\s@]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
