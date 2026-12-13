import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import { assertDemoConfig, DEMO_DELIVERY_CONFIG, DeliveryRefused, PROHIBITED_CHANNELS, refuseNonDemoChannel, simulateDemoDelivery } from "@/services/sachet/delivery/demo";

/**
 * The demo delivery adapter can never send a real message: it is pure, fails closed on any configuration but
 * the frozen demo one, refuses real channels by name, makes no network call, and no messaging SDK is installed.
 */

const ROOT = process.cwd();
const targets = [
  { areaId: "a1", areaName: "Chitwan District" },
  { areaId: "a2", areaName: "Nawalpur District" },
];

afterEach(() => vi.restoreAllMocks());

describe("demo delivery adapter", () => {
  it("records simulated success for aggregate audiences, with no recipients and honest wording", () => {
    const out = simulateDemoDelivery(targets, { now: new Date("2026-12-13T10:00:00Z") });
    expect(out).toHaveLength(2);
    for (const d of out) {
      expect(d).toMatchObject({ channel: "demo", adapter: "demo", status: "simulated_sent", failureReason: null });
      expect(d.audienceLabel).toMatch(/aggregate area target, no recipients/);
      expect(d.note).toMatch(/^Simulated delivery completed for the demonstration audience/);
      expect(d.note).not.toMatch(/residents|delivered to/i);
    }
  });

  it("records simulated failure accurately (all, or some targets)", () => {
    expect(simulateDemoDelivery(targets, { failure: "adapter_failure" }).every((d) => d.status === "simulated_failed" && d.failureReason)).toBe(true);
    expect(simulateDemoDelivery(targets, { failure: "partial_failure" }).map((d) => d.status)).toEqual(["simulated_sent", "simulated_failed"]);
  });

  it("fails closed when the demo configuration cannot be established", () => {
    for (const bad of [undefined, null, {}, { mode: "live", channel: "sms", adapter: "twilio" }, { ...DEMO_DELIVERY_CONFIG, extra: 1 }, { mode: "demo", channel: "sms", adapter: "demo" }]) {
      expect(() => assertDemoConfig(bad)).toThrow(DeliveryRefused);
    }
    expect(() => simulateDemoDelivery(targets, { config: { mode: "production" } })).toThrow(/Demo-only configuration could not be established/);
    expect(Object.isFrozen(DEMO_DELIVERY_CONFIG)).toBe(true);
  });

  it("refuses every real channel by name", () => {
    for (const ch of PROHIBITED_CHANNELS) {
      expect(() => refuseNonDemoChannel(ch)).toThrow(DeliveryRefused);
      expect(() => simulateDemoDelivery(targets, { channel: ch })).toThrow(/does not exist in Sachet and is refused/);
    }
  });

  it("makes no network call of any kind (fetch, http, https, net, tls are never touched)", () => {
    const spies = [
      vi.spyOn(globalThis, "fetch").mockImplementation(() => {
        throw new Error("network used");
      }),
      vi.spyOn(http, "request"),
      vi.spyOn(https, "request"),
      vi.spyOn(net, "connect"),
      vi.spyOn(tls, "connect"),
    ];
    simulateDemoDelivery(targets);
    simulateDemoDelivery(targets, { failure: "adapter_failure" });
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });

  it("imports nothing but zod and Sachet's wording, and reads no environment variable", () => {
    const src = readFileSync(join(ROOT, "src/services/sachet/delivery/demo.ts"), "utf8");
    const imports = [...src.matchAll(/^\s*import\s[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
    expect(imports.sort()).toEqual(["@/core/sachet", "zod"]);
    expect(src).not.toMatch(/process\.env|require\(|import\(|fetch\(/);
  });
});

// ---------- package scan: no SMS, email, push, broadcast or messaging SDK may be installed ----------

/** Real-world message transports. Any match fails the test suite (and so CI and the release check). */
const PROHIBITED_PACKAGES = [
  /^twilio$/, /^@twilio\//, /^@sendgrid\//, /^nodemailer/, /^@?mailgun/, /^mailgun\.js$/, /^postmark$/, /^resend$/, /^@mailchimp\//, /^mandrill/, /^@aws-sdk\/client-(sns|ses|sesv2|pinpoint|pinpoint-sms-voice|pinpoint-sms-voice-v2|connect)$/,
  /^aws-sdk$/, /^firebase-admin$/, /^firebase$/, /^@firebase\/messaging$/, /^web-push$/, /^node-pushnotifications$/, /^apn$/, /^@parse\/node-apn$/, /^node-gcm$/, /^onesignal/, /^@onesignal\//, /^expo-server-sdk$/,
  /^vonage$/, /^@vonage\//, /^nexmo$/, /^plivo/, /^messagebird$/, /^africastalking$/, /^telesign/, /^@sinch\//, /^sinch/, /^clicksend$/, /^textlocal/, /^bandwidth/, /^@bandwidth\//, /^telnyx$/, /^infobip/, /^@infobip-api\//,
  /^whatsapp/, /^@whiskeysockets\/baileys$/, /^whatsapp-web\.js$/, /^twitter-api/, /^telegraf$/, /^node-telegram-bot-api$/, /^@slack\/web-api$/, /^discord\.js$/, /^pusher$/, /^@pusher\//, /^ably$/, /^sms/, /^.*-sms$/, /^sparrow/, /^aakash/,
];

function installedPackages(): string[] {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));
  const fromLock = Object.keys(lock.packages ?? {}).map((p) => p.replace(/^.*node_modules\//, "")).filter(Boolean);
  return [...new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {}), ...fromLock])];
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sourceFiles(p) : /\.(ts|tsx|mts|mjs|js)$/.test(f) ? [p] : [];
  });
}

describe("package scan", () => {
  it("no SMS, email, push, broadcast or messaging package is installed (direct or transitive)", () => {
    const pkgs = installedPackages();
    expect(pkgs.length).toBeGreaterThan(50);
    const found = pkgs.filter((p) => PROHIBITED_PACKAGES.some((re) => re.test(p)));
    expect(found).toEqual([]);
  });

  it("no source file imports one, or names a messaging API host", () => {
    const offenders: string[] = [];
    for (const f of [...sourceFiles(join(ROOT, "src")), ...sourceFiles(join(ROOT, "scripts"))]) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/(?:from\s+|import\(\s*|require\(\s*)["']([^"']+)["']/g)) if (PROHIBITED_PACKAGES.some((re) => re.test(m[1]))) offenders.push(`${f}: ${m[1]}`);
      if (/api\.twilio\.com|api\.sendgrid\.com|fcm\.googleapis\.com|smtp\.|hooks\.slack\.com|graph\.facebook\.com\/.*\/messages/i.test(src)) offenders.push(`${f}: messaging host`);
    }
    expect(offenders).toEqual([]);
  });

  it("no environment variable configures a delivery transport", () => {
    const env = readFileSync(join(ROOT, "src/server/env.ts"), "utf8");
    expect(env).not.toMatch(/SMS|SMTP|TWILIO|SENDGRID|PUSH|FCM|WEBHOOK|DELIVERY|DEMO_MODE/i);
  });
});
