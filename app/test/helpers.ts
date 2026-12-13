import { readFileSync } from "node:fs";
import { join } from "node:path";

export function fixture(name: string): string {
  return readFileSync(join(__dirname, "fixtures", name), "utf8");
}

/** A fetch stand-in that replays recorded responses in order. Never touches the network. */
export function replay(responses: { status: number; body: string; headers?: Record<string, string> }[]) {
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    const r = responses[Math.min(calls.length - 1, responses.length - 1)];
    return new Response(r.body, { status: r.status, headers: r.headers });
  };
  return { fetcher, calls };
}
