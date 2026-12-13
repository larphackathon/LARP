import type { EvidenceCheck } from "./messages";

/**
 * A light check of an answer against the tool results of the same turn: every number in the
 * answer that looks like a measurement is compared with the numbers the tools returned. A number
 * that matches nothing is listed (it may be derived, general background, or wrong), so the page can
 * say "check these" instead of implying every figure was verified. Years, list markers and small
 * whole numbers are skipped.
 */

const NUM = /(?<![\w.])[-−]?\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?<![\w.])[-−]?\d+(?:\.\d+)?/g;

function collect(value: unknown, out: number[]) {
  if (typeof value === "number" && Number.isFinite(value)) out.push(value);
  else if (Array.isArray(value)) for (const v of value) collect(v, out);
  else if (value && typeof value === "object") for (const v of Object.values(value)) collect(v, out);
  else if (typeof value === "string") {
    for (const m of value.matchAll(NUM)) {
      const n = Number(m[0].replace(/,/g, "").replace("−", "-"));
      if (Number.isFinite(n)) out.push(n);
    }
  }
}

export function numbersIn(values: unknown[]): number[] {
  const out: number[] = [];
  for (const v of values) collect(v, out);
  return out;
}

function decimals(s: string): number {
  const i = s.indexOf(".");
  return i === -1 ? 0 : s.length - i - 1;
}

export function checkAnswer(answer: string, toolData: unknown[]): EvidenceCheck {
  // Leave code blocks and markdown list markers out
  const text = answer.replace(/```[\s\S]*?```/g, " ").replace(/^\s*\d+\.\s/gm, " ");
  const known = numbersIn(toolData);
  const unmatched = new Set<string>();
  let checked = 0;
  for (const m of text.matchAll(NUM)) {
    const raw = m[0];
    const n = Number(raw.replace(/,/g, "").replace("−", "-"));
    if (!Number.isFinite(n)) continue;
    const isInt = !raw.includes(".");
    if (isInt && Math.abs(n) <= 12) continue; // counts, list items, months
    if (isInt && n >= 1800 && n <= 2100) continue; // years
    checked++;
    const tol = Math.max(0.5 * 10 ** -decimals(raw), Math.abs(n) * 0.005);
    const sameMagnitude = known.some((k) => Math.abs(k - n) <= tol || Math.abs(Math.abs(k) - Math.abs(n)) <= tol);
    // Percentages are often shown as 0.42 → 42 %
    const asPercent = known.some((k) => Math.abs(k * 100 - n) <= tol);
    if (!sameMagnitude && !asPercent) unmatched.add(raw);
  }
  return { checked, unmatched: [...unmatched].slice(0, 12) };
}
