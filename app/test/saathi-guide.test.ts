import { describe, expect, it } from "vitest";
import { AssistantContextSchema } from "@/ai/context";
import { historyFor } from "@/ai/client";
import { explainFailure, guideAnswer, pageContext, pageHelp } from "@/ai/guide";
import { GUIDE_MODEL, type ChatMessage } from "@/ai/messages";
import { NAV_GROUPS } from "@/config/navigation";
import { readPrefs, writePrefs } from "@/components/assistant/saathi-prefs";

const ROUTES = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));

function memoryStore(initial?: string) {
  let v: string | null = initial ?? null;
  return { getItem: () => v, setItem: (_k: string, x: string) => void (v = x), get value() { return v; } };
}

describe("page awareness", () => {
  it("knows every page in the navigation registry", () => {
    for (const href of ROUTES) {
      const h = pageHelp(href);
      expect(h.href).toBe(href);
      expect(h.what.length).toBeGreaterThan(10);
      expect(h.chips.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("resolves sub-paths to their page and unknown paths to the dashboard", () => {
    expect(pageHelp("/map/anything").href).toBe("/map");
    expect(pageHelp("/map/").href).toBe("/map");
    expect(pageHelp("/no-such-page").href).toBe("/");
  });

  it("produces a context the server accepts, with page text only", () => {
    for (const href of ["/", "/map", "/field", "/some/odd_path"]) {
      const c = pageContext(href);
      expect(AssistantContextSchema.safeParse(c).success, href).toBe(true);
      expect(c.type).toBe("page");
      expect(Object.keys(c.data).sort()).toEqual(["howToUse", "page", "purpose"]);
    }
  });
});

describe("built-in guide", () => {
  it("answers how-the-app-works questions from written text", () => {
    expect(guideAnswer("What is Sachet?", "/").title).toBe("What Sachet is");
    expect(guideAnswer("are the alerts real? do you send sms", "/alerts").title).toBe("Do alerts get sent?");
    expect(guideAnswer("is this an official warning", "/map").body).toMatch(/not|No\./);
    expect(guideAnswer("how do I check a place", "/").links.map((l) => l.href)).toContain("/map");
    expect(guideAnswer("what is demo data", "/").body).toMatch(/fictional/);
  });

  it("never invents data: a live-data question is declined and pointed to the pages", () => {
    const a = guideAnswer("what is the PM2.5 in Kathmandu right now", "/");
    expect(a.needsData).toBe(true);
    expect(a.body).toMatch(/Gemini/);
    expect(a.body).not.toMatch(/\d+\s*µg/);
    expect(a.links.length).toBeGreaterThan(0);
  });

  it("falls back to the nearest pages, then to the current page, without making things up", () => {
    expect(guideAnswer("tell me about incidents timeline", "/").links.map((l) => l.href)).toContain("/incidents");
    const none = guideAnswer("zzzz qqqq", "/field");
    expect(none.body).toContain("Field safety");
    expect(none.needsData).toBe(false);
  });

  it("every link it gives is a real page", () => {
    const allowed = new Set(ROUTES.concat(["/methodology#sources"]));
    for (const q of ["what is sachet", "official warning", "demo", "alerts", "levels", "check a place", "report", "stale", "theme", "voice", "sources", "weather today"]) {
      for (const l of guideAnswer(q, "/").links) expect(allowed.has(l.href), `${q} -> ${l.href}`).toBe(true);
    }
  });
});

describe("failure explanations", () => {
  it("explains each class of failure and says what to do next", () => {
    for (const code of ["not_configured", "rate_limited", "http_429", "quota_exhausted", "unavailable", "http_503", "timeout", "request", "something_new"]) {
      const e = explainFailure(code);
      expect(e.why.length).toBeGreaterThan(10);
      expect(e.next.length).toBeGreaterThan(5);
    }
    expect(explainFailure("unavailable").why).toMatch(/Google|Gemini/);
    expect(explainFailure("not_configured").next).toMatch(/GEMINI_API_KEY/);
  });
});

describe("guide messages are kept out of the model's history", () => {
  const m = (role: "user" | "assistant", text: string, model?: string): ChatMessage => ({ id: text, role, text, createdAt: "2026-12-16T00:00:00Z", status: "complete", model });
  it("drops guide questions and answers from the recap sent to Gemini", () => {
    const h = historyFor([m("user", "real question"), m("assistant", "real answer", "gemini-x"), m("user", "guide q", GUIDE_MODEL), m("assistant", "guide a", GUIDE_MODEL)]);
    expect(h.map((x) => x.text)).toEqual(["real question", "real answer"]);
  });
});

describe("Saathi preferences", () => {
  it("starts as not greeted and not hidden", () => {
    expect(readPrefs(memoryStore())).toEqual({ greeted: false, hidden: false });
  });
  it("remembers the greeting so a returning visitor is not greeted again", () => {
    const s = memoryStore();
    writePrefs({ greeted: true }, s);
    expect(readPrefs(s)).toEqual({ greeted: true, hidden: false });
    writePrefs({ hidden: true }, s);
    expect(readPrefs(s)).toEqual({ greeted: true, hidden: true });
    writePrefs({ hidden: false }, s);
    expect(readPrefs(s).hidden).toBe(false);
  });
  it("survives corrupt or unavailable storage", () => {
    expect(readPrefs(memoryStore("{not json"))).toEqual({ greeted: false, hidden: false });
    expect(readPrefs(memoryStore('{"greeted":"yes"}'))).toEqual({ greeted: false, hidden: false });
    expect(readPrefs(undefined)).toEqual({ greeted: false, hidden: false });
    const throwing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(() => writePrefs({ greeted: true }, throwing)).not.toThrow();
  });
});
