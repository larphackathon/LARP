"use client";

import { useCallback, useEffect, useState } from "react";

export type ApiState<T> =
  | { status: "idle"; data: null; error: null }
  | { status: "loading"; data: T | null; error: null }
  | { status: "ready"; data: T; error: null }
  | { status: "error"; data: null; error: string };

type Settled<T> = { key: string; ok: true; data: T } | { key: string; ok: false; error: string };

/**
 * Fetches one of our own /api routes (never a provider: the browser has no provider access).
 * Pass null to skip. Aborts on change, exposes retry. Kept small on purpose; TanStack Query can
 * replace it when caching across components is needed (architecture.md).
 */
export function useApi<T>(url: string | null): ApiState<T> & { retry: () => void } {
  const [nonce, setNonce] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const [last, setLast] = useState<T | null>(null);
  const retry = useCallback(() => setNonce((n) => n + 1), []);
  const key = url ? `${nonce}|${url}` : null;

  useEffect(() => {
    if (!url || !key) return;
    const ctrl = new AbortController();
    fetch(url, { signal: ctrl.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error?.message ?? `The server answered ${res.status}.`);
        setSettled({ key, ok: true, data: body as T });
        setLast(body as T);
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setSettled({ key, ok: false, error: e instanceof Error ? e.message : "Request failed." });
      });
    return () => ctrl.abort();
  }, [url, key]);

  if (!key) return { status: "idle", data: null, error: null, retry };
  if (!settled || settled.key !== key) return { status: "loading", data: last, error: null, retry };
  if (!settled.ok) return { status: "error", data: null, error: settled.error, retry };
  return { status: "ready", data: settled.data, error: null, retry };
}

/** Several of our own /api URLs fetched together; each settles on its own (ok or error). */
export function useApiMany<T>(urls: string[]): { loading: boolean; results: ({ ok: true; data: T } | { ok: false; error: string })[] } {
  const key = urls.join("\n");
  const [settled, setSettled] = useState<{ key: string; results: ({ ok: true; data: T } | { ok: false; error: string })[] } | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    const list = key ? key.split("\n") : [];
    Promise.all(
      list.map((u) =>
        fetch(u, { signal: ctrl.signal })
          .then(async (res) => {
            const body = await res.json().catch(() => null);
            if (!res.ok) return { ok: false as const, error: body?.error?.message ?? `The server answered ${res.status}.` };
            return { ok: true as const, data: body as T };
          })
          .catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "Request failed." })),
      ),
    ).then((results) => {
      if (!ctrl.signal.aborted) setSettled({ key, results });
    });
    return () => ctrl.abort();
  }, [key]);
  if (!settled || settled.key !== key) return { loading: true, results: [] };
  return { loading: false, results: settled.results };
}
