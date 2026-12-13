import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { FIELD_TEXT, FRESHNESS_LABEL, MAP_RECORD_TYPES, OUTDOOR_RELEVANCE, ROUTE_TEXT } from "@/core/sachet-map";
import { ALERT_DEMO_NOTICE, ESTIMATE_NOTICE, RISK_LEVEL_META } from "@/core/sachet";
import { systemInstruction } from "@/ai/prompts/system";

/**
 * Copy check for banned phrases (Prompt 4 §6C, §7E, §15; STATE.md P4 tests). Scans the Sachet UI, labels,
 * services that write user-facing text, and the assistant prompt. A phrase is allowed only where the same
 * line negates it ("cannot tell you that a route is safe", "not an official warning").
 */
const ROOT = join(__dirname, "../../src");
const SCAN = ["app/page.tsx", "app/sachet-dashboard.tsx", "app/map", "app/field", "app/incidents", "app/alerts", "app/about", "modules/sachet", "components/sachet", "core/sachet.ts", "core/sachet-map.ts", "services/sachet", "ai/prompts", "ai/tools/sachet.ts"];

function files(p: string): string[] {
  const abs = join(ROOT, p);
  if (statSync(abs).isFile()) return [abs];
  return readdirSync(abs).flatMap((f) => files(join(p, f)));
}

const NEGATION = /\b(not|never|no|cannot|can't|without|isn't|doesn't|nor|must not|nothing)\b/i;

const BANNED: { phrase: RegExp; why: string; allow?: RegExp }[] = [
  { phrase: /guarantee[ds]? (that )?(the |a |your |this )?(route|field|place|area|site)? ?(is |are )?safe/i, why: "safety guarantee" },
  { phrase: /\bguaranteed safe\b/i, why: "safety guarantee" },
  { phrase: /\bsafe(st)? route\b/i, why: "route safety claim" },
  { phrase: /\bsafest\b/i, why: "route ranking claim" },
  { phrase: /\b(hazard|risk|danger)[- ]free\b/i, why: "absence-of-hazard claim" },
  { phrase: /\b100 ?% (accurate|accuracy|reliable|safe|certain)\b/i, why: "accuracy claim" },
  { phrase: /\b(always|fully) accurate\b/i, why: "accuracy claim" },
  { phrase: /\byou are (in danger|safe|at risk|not at risk)\b/i, why: "personal danger or safety claim" },
  { phrase: /\b(this|the|your) (route|field|place|area) is safe\b/i, why: "place safety claim" },
  { phrase: /\bno risk\b/i, why: "absence-of-risk claim" },
  { phrase: /\b(live|real-time) (data|values?|readings?|conditions|feed)\b/i, why: "'live' wording (stale data must never be called live)" },
  {
    phrase: /\bofficial warnings?\b/i,
    why: "estimate presented as an official warning",
    // Allowed: negations, the list of what is not connected, and the legend entry for a type that has no data
    allow: /(not an? official warning|never an official warning|official warnings?[^.]{0,40}(not connected|none)|no verified official warning|"Official warning"|official_warning|official warning feed|is_official_warning|isOfficialWarning|for official warnings, follow|official warnings and Sachet|None are connected)/i,
  },
  { phrase: /\bpredict(s|ed|ion)? (an? )?(wildlife )?attack/i, why: "wildlife attack prediction" },
  { phrase: /\btrack(s|ing)? (you|your|users?)\b/i, why: "tracking claim" },
];

function violations(text: string, file: string): string[] {
  const out: string[] = [];
  text.split("\n").forEach((line, i) => {
    for (const b of BANNED) {
      const m = line.match(b.phrase);
      if (!m) continue;
      if (b.allow?.test(line)) continue;
      const before = line.slice(0, m.index);
      if (NEGATION.test(before.slice(-60))) continue;
      out.push(`${file}:${i + 1}: ${b.why}: "${line.trim().slice(0, 140)}"`);
    }
  });
  return out;
}

describe("banned phrases", () => {
  it("do not appear in Sachet UI text, labels, services or assistant prompts", () => {
    const found = SCAN.flatMap(files)
      .filter((f) => /\.(tsx?|md)$/.test(f))
      .flatMap((f) => violations(readFileSync(f, "utf8"), relative(ROOT, f)));
    expect(found).toEqual([]);
  });

  it("do not appear in the fixed wording shown to people", () => {
    const fixed = [
      ...Object.values(ROUTE_TEXT),
      ...Object.values(FIELD_TEXT),
      ...Object.values(OUTDOOR_RELEVANCE).map((o) => o.text),
      ...Object.values(MAP_RECORD_TYPES).map((m) => `${m.label}. ${m.legend}`),
      ...Object.values(FRESHNESS_LABEL),
      ...Object.values(RISK_LEVEL_META).map((m) => `${m.label}. ${m.meaning}`),
      ESTIMATE_NOTICE,
      ALERT_DEMO_NOTICE,
      systemInstruction({ today: "2026-12-13", webResearch: true }),
    ].join("\n");
    expect(violations(fixed, "fixed wording")).toEqual([]);
  });

  it("catches the phrases it is meant to catch", () => {
    for (const bad of ["This is a safe route.", "Guaranteed safe for work", "100% accurate", "You are in danger", "Live data from the station", "Official warning issued for Chitwan", "The route is hazard-free"])
      expect(violations(bad, "probe").length, bad).toBeGreaterThan(0);
    for (const ok of ["Sachet cannot tell you that a route is safe.", "Sachet estimate, not an official warning.", "Official warnings (not connected)", "Low concern: not a safety guarantee."])
      expect(violations(ok, "probe"), ok).toEqual([]);
  });

  it("never calls a level 'safe' and keeps low concern distinct from missing data", () => {
    expect(Object.values(RISK_LEVEL_META).map((m) => m.label.toLowerCase())).not.toContain("safe");
    expect(RISK_LEVEL_META.insufficient_data.meaning).toMatch(/not the same as low concern/);
    expect(RISK_LEVEL_META.low.meaning).toMatch(/not a safety guarantee/);
  });
});
