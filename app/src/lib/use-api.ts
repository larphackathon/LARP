"use client";

import { useCallback, useEffect, useState } from "react";

export type ApiState<T> =
  | { status: "idle"; data: null; error: null }
  | { status: "loading"; data: T | null; error: null }
  | { status: "ready"; data: T; error: null }
  | { status: "error"; data: null; error: string };


type Outcome<T> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Responses shared between components for a short time, so two panels asking for the same URL
 * make one request (several panels on one page often need the same comparison or entity list).
 * Only successful answers are kept; a retry always goes to the server.
 */
const SHARE_MS = 60_000;
const shared = new Map<string, { at: number; promise: Promise<Outcome<unknown>> }>();

export function getJson<T>(url: string, force = false): Promise<Outcome<T>> {
  const hit = shared.get(url);
  if (!force && hit && Date.now() - hit.at < SHARE_MS) return hit.promise as Promise<Outcome<T>>;
  const promise: Promise<Outcome<unknown>> = fetch(url)
    .then(async (res) => {
      const body = await res.json().catch(() => null);
      if (!res.ok) return { ok: false as const, error: body?.error?.message ?? `The server answered ${res.status}.` };
      return { ok: true as const, data: body as unknown };
    })
    .catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "Request failed." }));
  shared.set(url, { at: Date.now(), promise });
  promise.then((o) => {
    if (!o.ok && shared.get(url)?.promise === promise) shared.delete(url);
  });
  if (shared.size > 200) shared.delete(shared.keys().next().value!);
  return promise as Promise<Outcome<T>>;
}

type Settled<T> = { key: string; ok: true; data: T } | { key: string; ok: false; error: string };

/**
 * Fetches one of our own /api routes (never a provider: the browser has no provider access).
 * Pass null to skip. Aborts on change, exposes retry. Kept small on purpose; TanStack Query can
 * replace it when caching across components is needed (architecture.md).
 */
export function useApi<T>(url: string | null, opts: { fresh?: boolean } = {}): ApiState<T> & { retry: () => void } {
  const fresh = Boolean(opts.fresh);
  const [nonce, setNonce] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const [last, setLast] = useState<T | null>(null);
  const retry = useCallback(() => setNonce((n) => n + 1), []);
  const key = url ? `${nonce}|${url}` : null;

  useEffect(() => {
    if (!url || !key) return;
    let cancelled = false;
    // fresh: answers depend on who is signed in (Sachet governance pages), so never reuse a shared response
    getJson<T>(url, fresh || nonce > 0).then((o) => {
      if (cancelled) return;
      if (o.ok) {
        setSettled({ key, ok: true, data: o.data });
        setLast(o.data);
      } else setSettled({ key, ok: false, error: o.error });
    });
    return () => {
      cancelled = true;
    };
  }, [url, key, nonce, fresh]);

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
    let cancelled = false;
    const list = key ? key.split("\n") : [];
    Promise.all(list.map((u) => getJson<T>(u))).then((results) => {
      if (!cancelled) setSettled({ key, results });
    });
    return () => {
      cancelled = true;
    };
  }, [key]);
  if (!settled || settled.key !== key) return { loading: true, results: [] };
  return { loading: false, results: settled.results };
}
