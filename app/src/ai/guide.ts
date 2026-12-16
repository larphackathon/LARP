import { NAV_GROUPS, type NavItem } from "@/config/navigation";
import type { AssistantContext } from "./context";

/**
 * Saathi's built-in guide. It is plain, reviewed text about how Sachet works, kept in code so it
 * is available when Gemini is not: no network, no model, nothing generated. Everything it shows is
 * labelled "Built-in guide, not AI". It never claims to have done anything; it only explains and links.
 *
 * It explains the app, not the data. For data ("what is the air like in Pokhara?") the answer must
 * come from Gemini and the read-only data tools, so the guide says so instead of guessing.
 */

export const GUIDE_LABEL = "Built-in guide, not AI";

const ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

export interface PageHelp {
  href: string;
  label: string;
  /** What this page is for, in a sentence */
  what: string;
  /** How to use it, short steps */
  how: string[];
  /** Questions worth asking Saathi here */
  chips: string[];
}

const HELP: Record<string, { how: string[]; chips: string[] }> = {
  "/": {
    how: [
      "Read the red-bordered DEMO banner first: the incident records are fictional, so the workflow can be shown.",
      "Open “Why this level?” under an assessment to see the evidence, confidence and what is missing.",
      "Use the Hazard map to check a place, or Field safety for plain-language guidance.",
    ],
    chips: ["What does this dashboard show?", "What does “Moderate concern” mean?", "Which parts of this page are demo data?"],
  },
  "/map": {
    how: [
      "Turn layers on from the layer list. Each one shows its source, kind and date.",
      "Choose a place to get a check that explains every level, or draw a route for a manual route check.",
      "Levels are estimates. They are never official warnings.",
    ],
    chips: ["How do I check a place?", "What do the map colours mean?", "Is this an official warning?"],
  },
  "/field": {
    how: ["Pick your area.", "Read what is known about rain, rivers, landslides, wildlife and air, in plain words.", "Follow the official sources listed for anything urgent."],
    chips: ["What does this page tell a farmer?", "Why does it say “not enough data”?", "Where do the official warnings come from?"],
  },
  "/incidents": {
    how: ["Filter the timeline by type or place.", "Each entry shows where it came from, the date it describes and whether anyone verified it."],
    chips: ["Which incidents are verified?", "What is the difference between observed and forecast?", "Which records are demo data?"],
  },
  "/alerts": {
    how: ["Alerts here are demonstrations. Nothing is ever sent to a phone.", "Try the approval, expiry and all-clear steps with a demo sign-in."],
    chips: ["Are these alerts real?", "How does alert approval work?", "How do I try the demo workflow?"],
  },
  "/report": {
    how: ["Describe what you saw and where.", "Reports stay unverified until a verifier checks them. No contact details are collected."],
    chips: ["What happens to my report?", "Who verifies reports?", "Is my report public?"],
  },
  "/ops": {
    how: ["Check feed health and the ingestion heartbeat.", "The audit trail lists who did what in the demo workflow."],
    chips: ["What does feed health mean?", "What is in the audit trail?", "Why is a source not responding?"],
  },
  "/login": {
    how: ["Pick a fictional demo account to try the verification and alert workflow.", "These accounts are not real people and hold no real permissions."],
    chips: ["What can each demo role do?", "Is this a real sign-in?"],
  },
  "/about": {
    how: ["Read what Sachet covers and what it does not.", "Each data source lists its status and licence."],
    chips: ["What is Sachet?", "What is still future work?", "Which sources does Sachet use?"],
  },
  "/climate": {
    how: ["Each indicator shows its period, data kind, comparison, trend and source.", "Use the date range to change the period."],
    chips: ["How do I read this indicator?", "What is “modelled” data?", "Where does this value come from?"],
  },
  "/geographic": {
    how: ["Pick a place, then switch layers on and off.", "Select a hotspot to ask Saathi about it."],
    chips: ["How do I pick a place?", "What is a hotspot here?", "What do these layers show?"],
  },
  "/assistant": {
    how: ["Ask a question. Answers come only from cited data records.", "Open the sources under an answer to check them."],
    chips: ["What can you answer?", "How do I check your sources?", "What can you not do?"],
  },
  "/methodology": {
    how: ["Read how each data kind is defined and checked.", "Sources list their licences and update frequency."],
    chips: ["What are the data kinds?", "How is stale data handled?", "How are values checked?"],
  },
};

const GENERIC_CHIPS = ["What can I do on this page?", "What is Sachet?", "Where does this data come from?"];

function match(pathname: string): NavItem | undefined {
  const path = pathname.replace(/\/+$/, "") || "/";
  const exact = ITEMS.find((i) => i.href === path);
  if (exact) return exact;
  return ITEMS.filter((i) => i.href !== "/" && path.startsWith(`${i.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
}

/** What Saathi knows about the page the person is on. Falls back to the registry description. */
export function pageHelp(pathname: string): PageHelp {
  const item = match(pathname) ?? ITEMS[0];
  const extra = HELP[item.href];
  return {
    href: item.href,
    label: item.label,
    what: item.description,
    how: extra?.how ?? [],
    chips: extra?.chips ?? GENERIC_CHIPS,
  };
}

/** Sent with a typed question so Gemini knows which page the question was asked on. Page text only, no user data. */
export function pageContext(pathname: string): AssistantContext {
  const h = pageHelp(pathname);
  return {
    type: "page",
    title: h.label,
    page: /^\/[a-z0-9\-/]*$/.test(pathname) ? pathname.slice(0, 60) : h.href,
    data: { page: h.label, purpose: h.what, howToUse: h.how },
  };
}

interface Topic {
  id: string;
  /** Any of these words or phrases in the question selects the topic */
  triggers: RegExp;
  title: string;
  body: string;
  links?: { href: string; label: string }[];
}

const TOPICS: Topic[] = [
  {
    id: "what",
    triggers: /\b(what is|what's|about|purpose|explain) (sachet|this (app|site|tool|platform))\b|\bwhat (does|do) (sachet|this (app|site)) do\b|^(what is sachet|who are you)\b/i,
    title: "What Sachet is",
    body: "Sachet is a prototype hazard-intelligence workspace for Nepal. For a place, it shows what is recorded, forecast or reported, with the source, the time it describes and what is missing. Its risk levels are estimates from a rule-based engine, not official warnings, and alerts are demonstrations: nothing is ever sent.",
    links: [{ href: "/about", label: "About and sources" }],
  },
  {
    id: "official",
    triggers: /\b(official|warning|warnings|safe|safety|evacuat|emergency|dhm|ndrrma)\b/i,
    title: "Is this an official warning?",
    body: "No. Sachet's levels are estimates to help you look at the evidence. For flood, landslide or weather warnings, follow Nepal's official sources (the Department of Hydrology and Meteorology and local authorities). In an emergency, contact them directly. Sachet cannot promise that a place or route is safe.",
    links: [{ href: "/about", label: "Sources and limits" }],
  },
  {
    id: "demo",
    triggers: /\b(demo|fictional|fake|sample|real data|real incident)\b/i,
    title: "What is demo data?",
    body: "The incident, alert and account records in this prototype are fictional and marked DEMO wherever they appear, so the verification and alert workflow can be shown. Values fetched from real providers (weather, air quality, river and map data) are shown separately, each with its data kind, time and freshness.",
    links: [{ href: "/incidents", label: "Incidents" }, { href: "/methodology", label: "Data kinds" }],
  },
  {
    id: "alerts",
    triggers: /\b(alert|alerts|sms|notification|notify|send)\b/i,
    title: "Do alerts get sent?",
    body: "No. The Alert centre shows how approval, expiry and all-clear would work, using fictional records. Nothing is sent to any phone or channel.",
    links: [{ href: "/alerts", label: "Alert centre" }],
  },
  {
    id: "level",
    triggers: /\b(level|concern|risk|moderate|high|critical|insufficient|colour|color|legend)\b/i,
    title: "What the levels mean",
    body: "Each assessment has a level: insufficient data, low, moderate, high or critical concern. The level comes from a rule-based engine and is never averaged away from the evidence. “Insufficient data” means Sachet does not have enough to say, which is different from “safe”. Open “Why this level?” to see the evidence, confidence and what is missing.",
    links: [{ href: "/", label: "Dashboard" }, { href: "/methodology", label: "Methodology" }],
  },
  {
    id: "place",
    triggers: /\b(check|find|search|pick|choose|select) (a |my |the )?(place|area|district|location|village|town)\b|\bplace check\b|\bhow do i (check|look up)\b/i,
    title: "How to check a place",
    body: "Open the Hazard map, choose a place (search or tap a district), and read the place check: it lists each hazard, its level and the evidence behind it. You can also draw a route for a manual route check.",
    links: [{ href: "/map", label: "Hazard map" }, { href: "/field", label: "Field safety" }],
  },
  {
    id: "report",
    triggers: /\b(report|reporting|i saw|submit)\b/i,
    title: "Reporting a hazard",
    body: "Use Report a hazard to describe what you saw and where. Reports stay unverified until a verifier checks them, and Sachet does not collect contact details.",
    links: [{ href: "/report", label: "Report a hazard" }],
  },
  {
    id: "fresh",
    triggers: /\b(stale|fresh|freshness|old data|up to date|how (old|recent)|update)\b/i,
    title: "How fresh is the data?",
    body: "Every value shows its data kind and the time it describes. Stale values are marked stale and are never called live. The header shows how many sources answered their most recent request, and Operations shows each feed's health.",
    links: [{ href: "/ops", label: "Operations" }, { href: "/methodology#sources", label: "Sources" }],
  },
  {
    id: "theme",
    triggers: /\b(theme|dark mode|dark|light mode|colou?r scheme|appearance)\b/i,
    title: "Changing the theme",
    body: "Use the palette button in the top bar to choose Premium Light, Premium Dark, Midnight, Pahad or Himal Dawn. Your choice is remembered in this browser.",
  },
  {
    id: "voice",
    triggers: /\b(voice|speak|talk|microphone|mic)\b/i,
    title: "Talking to Saathi",
    body: "Press Start talking in Saathi's panel. The microphone is on only during a voice session, and audio goes to Google Gemini while it is on. Sachet does not record or store audio. Voice needs Gemini to be connected; typing needs it too, except for this built-in guide.",
  },
  {
    id: "sources",
    triggers: /\b(source|sources|licen[cs]e|attribution|where does|where do)\b/i,
    title: "Where the data comes from",
    body: "Each value carries its source, licence and attribution wherever it appears. The About page and Methodology list every source with its status.",
    links: [{ href: "/about", label: "About and sources" }, { href: "/methodology#sources", label: "Methodology" }],
  },
];

export interface GuideAnswer {
  title: string;
  body: string;
  links: { href: string; label: string }[];
  /** True when the question needs live data, which this guide cannot supply */
  needsData: boolean;
}

const DATA_QUESTION = /\b(right now|currently|today|tonight|tomorrow|forecast|temperature|rain(fall)?|pm2\.5|aqi|air quality|river|flood level|landslide risk|weather)\b/i;

/**
 * Answers from the built-in text only. Returns the best matching topic, or a pointer to the pages
 * that match the question's words. A question about live data gets an honest "I need Gemini for that".
 */
export function guideAnswer(question: string, pathname: string): GuideAnswer {
  const q = question.trim();
  const topic = TOPICS.find((t) => t.triggers.test(q));
  if (topic) return { title: topic.title, body: topic.body, links: topic.links ?? [], needsData: false };

  const words = q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const scored = ITEMS.map((i) => ({ i, s: words.filter((w) => i.keywords.some((k) => k.includes(w) || w.includes(k)) || i.label.toLowerCase().includes(w)).length }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 3);

  if (DATA_QUESTION.test(q)) {
    return {
      title: "That needs live data",
      body: "Answering that means looking up current records, which only Saathi with Gemini can do. The built-in guide can explain how Sachet works but cannot read data. You can find the same information yourself on the pages below, where every value shows its source and time.",
      links: [{ href: "/map", label: "Hazard map" }, { href: "/field", label: "Field safety" }, { href: "/climate", label: "Command center" }],
      needsData: true,
    };
  }
  if (scored.length) {
    return {
      title: "These pages may help",
      body: `I could not find a written answer for that, but ${scored.map((x) => x.i.label).join(", ")} ${scored.length === 1 ? "looks" : "look"} relevant.`,
      links: scored.map((x) => ({ href: x.i.href, label: x.i.label })),
      needsData: false,
    };
  }
  const here = pageHelp(pathname);
  return {
    title: "I can explain how Sachet works",
    body: `I could not match that to a topic. On ${here.label}: ${here.what} Try asking what Sachet is, what a level means, how to check a place, or whether alerts are real.`,
    links: [{ href: "/about", label: "About and sources" }],
    needsData: false,
  };
}

/** Plain-language reason and next step for an assistant failure, from the error code the server gave. Never claims more than is known. */
export function explainFailure(code: string | undefined): { why: string; next: string } {
  switch (code) {
    case "not_configured":
      return { why: "This Sachet server has no Gemini key set, so there is no AI to ask.", next: "The built-in guide still works. The person running the server can add GEMINI_API_KEY (see the README)." };
    case "http_429":
    case "rate_limited":
      return { why: "Too many questions were sent in a short time, or Gemini's rate limit for this key was reached.", next: "Wait a minute and try again." };
    case "quota_exhausted":
      return { why: "Gemini's daily allowance for this key is used up. It resets once a day.", next: "Try again later. The built-in guide works meanwhile." };
    case "unavailable":
    case "http_502":
    case "http_503":
    case "http_504":
      return { why: "Gemini is overloaded or not answering. This is on Google's side, not a problem with your question.", next: "Try again in a moment. Sachet already tried a second model." };
    case "timeout":
      return { why: "Gemini took too long to answer.", next: "Try again, or ask a shorter question." };
    case "request":
      return { why: "The connection to Sachet dropped before an answer arrived.", next: "Check your connection and press Retry." };
    default:
      return { why: "The answer could not be completed.", next: "Press Retry. If it keeps failing, the built-in guide still works." };
  }
}
