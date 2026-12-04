"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/* ── счётчик запросов в полёте: по нему рисуется верхняя полоса загрузки и блокируются кнопки на время записи ── */
let inflight = 0;
let mutating = 0;
const listeners = new Set<() => void>();
const emit = () => {
  if (typeof document !== "undefined") {
    document.documentElement.toggleAttribute("data-busy", inflight > 0);
    document.documentElement.toggleAttribute("data-mutating", mutating > 0);
  }
  listeners.forEach((l) => l());
};
const track = async <T,>(write: boolean, p: Promise<T>): Promise<T> => {
  inflight++; if (write) mutating++; emit();
  try { return await p; } finally { inflight--; if (write) mutating--; emit(); }
};
/** true, пока выполняется хотя бы один запрос к серверу. */
export const useNetworkBusy = () => useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => inflight > 0, () => false);

export async function api<T = unknown>(url: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? (opts.body ? "POST" : "GET");
  const res = await track(method !== "GET", fetch(url, {
    method,
    headers: opts.body ? { "content-type": "application/json" } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  }));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Ошибка ${res.status}`);
  if (method !== "GET") cache.clear(); // любая запись делает закэшированные списки устаревшими
  return data as T;
}

/* ── кэш «показать сразу, обновить в фоне»: при возврате на страницу данные видны мгновенно ── */
const cache = new Map<string, unknown>();
const inFlight = new Map<string, Promise<unknown>>();

/** Один запрос на URL, даже если его просят несколько компонентов одновременно. */
function fetchOnce<T>(url: string): Promise<T> {
  let p = inFlight.get(url) as Promise<T> | undefined;
  if (!p) {
    p = api<T>(url).then((d) => { cache.set(url, d); return d; }).finally(() => inFlight.delete(url));
    inFlight.set(url, p);
  }
  return p;
}

/** Загрузка данных админки с перезагрузкой после действий. loading=true только пока данных ещё нет совсем. */
export function useLoad<T>(url: string) {
  const [data, setData] = useState<T | null>(() => (cache.get(url) as T | undefined) ?? null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try { setData(await fetchOnce<T>(url)); setError(""); } catch (e) { setError((e as Error).message); }
  }, [url]);
  useEffect(() => {
    setData((cache.get(url) as T | undefined) ?? null);
    reload();
  }, [url, reload]);
  return { data, error, reload, loading: data === null && !error };
}

export const dt = (s: string | Date) => new Date(s).toLocaleString("ru-RU", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
