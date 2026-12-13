"use client";

import { useCallback, useEffect, useState } from "react";

export type ApiState<T> =
  | { status: "idle"; data: null; error: null }
  | { status: "loading"; data: T | null; error: null }
  | { status: "ready"; data: T; error: null }
  | { status: "error"; data: null; error: string };

/**
 * Fetches one of our own /api routes (never a provider: the browser has no provider access).
 * Pass null to skip. Aborts on change, exposes retry. Kept small on purpose; TanStack Query can
 * replace it when caching across components is needed (architecture.md).
 */
export function useApi<T>(url: string | null): ApiState<T> & { retry: () => void } {
  const [state, setState] = useState<ApiState<T>>({ status: "idle", data: null, error: null });
  const [nonce, setNonce] = useState(0);
  const retry = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!url) {
      setState({ status: "idle", data: null, error: null });
      return;
    }
    const ctrl = new AbortController();
    setState((s) => ({ status: "loading", data: s.data, error: null }));
    fetch(url, { signal: ctrl.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error?.message ?? `The server answered ${res.status}.`);
        setState({ status: "ready", data: body as T, error: null });
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setState({ status: "error", data: null, error: e instanceof Error ? e.message : "Request failed." });
      });
    return () => ctrl.abort();
  }, [url, nonce]);

  return { ...state, retry };
}
