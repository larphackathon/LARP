"use client";

/** Writes to Sachet's own /api/sachet routes (never a provider). Same-origin, so the session cookie is sent. */
export interface SendResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  code: string | null;
  issues: { code?: string; path?: string; message: string; severity?: string }[];
}

export async function sendJson<T = unknown>(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<SendResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, status: res.status, data: null, error: json?.error?.message ?? `The server answered ${res.status}.`, code: json?.error?.code ?? null, issues: Array.isArray(json?.error?.issues) ? json.error.issues : [] };
    }
    return { ok: true, status: res.status, data: json as T, error: null, code: null, issues: [] };
  } catch (e) {
    return { ok: false, status: 0, data: null, error: e instanceof Error ? e.message : "Request failed.", code: null, issues: [] };
  }
}

/** datetime-local value (device time) → ISO 8601 UTC, or null when empty or invalid. */
export function localToIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO → datetime-local value in the device's time zone. */
export function isoToLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
