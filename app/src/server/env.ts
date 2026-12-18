import "server-only";
import { z } from "zod";

/**
 * Server environment, validated with Zod. Every provider credential is optional: a missing key
 * turns that source into a labelled placeholder instead of stopping the app. Never prefix any of
 * these with NEXT_PUBLIC_.
 */
const optionalSecret = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v))
  .optional();

const EnvSchema = z.object({
  /** Postgres connection string (Supabase or other). Unset = embedded PGlite in app/.data (local dev). */
  DATABASE_URL: optionalSecret.pipe(z.string().regex(/^postgres(ql)?:\/\//, "must start with postgres:// or postgresql://").optional()),
  /** Folder for PGlite when DATABASE_URL is unset; "memory://" keeps it in memory */
  SACHET_PGLITE_DIR: optionalSecret,
  /** HMAC key for demo session cookies (Prompt 5). At least 32 characters when set. */
  SESSION_SECRET: optionalSecret.pipe(z.string().min(32).optional()),
  /** Code required for privileged demo roles on a deployed site (Prompt 5) */
  DEMO_ACCESS_CODE: optionalSecret,
  /** Bearer secret for POST /api/sachet/ingest (Prompt 3). At least 24 characters when set. */
  INGEST_SECRET: optionalSecret.pipe(z.string().min(24).optional()),
  OPENAQ_API_KEY: optionalSecret,
  NASA_FIRMS_MAP_KEY: optionalSecret,
  NOAA_NCEI_TOKEN: optionalSecret,
  GFW_API_KEY: optionalSecret,
  EMBER_API_KEY: optionalSecret,
  /** Gemini API key (Google AI Studio). Without it the assistant shows a setup message and makes no call. */
  GEMINI_API_KEY: optionalSecret,
  /** Override the configured model id (src/config/ai.ts) without a code change */
  GEMINI_MODEL: optionalSecret,
  /** Optional second model, used only when the first is unavailable. Must be checked for cost first. */
  GEMINI_FALLBACK_MODEL: optionalSecret,
  /** Override the Live API (voice) model id in src/config/ai.ts */
  GEMINI_LIVE_MODEL: optionalSecret,
  /** Voice conversations with Saathi (Gemini Live). "off" hides the microphone; text chat stays. */
  AI_VOICE: z.enum(["on", "off"]).default("on"),
  /** Which Gemini tier the key is on. Google Search grounding is offered only on "paid". */
  GEMINI_TIER: z.enum(["free", "paid"]).default("free"),
  /** Turn on the separate web research mode (Google Search grounding; paid tier only) */
  AI_WEB_RESEARCH: z.enum(["on", "off"]).default("off"),
  /** Comma-separated source ids to switch off, e.g. "nasa-power,owid" */
  DISABLED_SOURCES: z
    .string()
    .optional()
    .transform((v) => new Set((v ?? "").split(",").map((s) => s.trim()).filter(Boolean))),
});

export type ServerEnv = z.infer<typeof EnvSchema>;

let cached: ServerEnv | undefined;
/** Tests only: forget the parsed environment so a changed process.env is read again. */
export function resetServerEnv() {
  cached = undefined;
}
export function serverEnv(): ServerEnv {
  if (!cached) {
    const r = EnvSchema.safeParse(process.env);
    if (!r.success) throw new Error(`Invalid server environment: ${r.error.issues.map((i) => i.path.join(".")).join(", ")}`);
    cached = r.data;
  }
  return cached;
}
