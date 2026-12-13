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
  OPENAQ_API_KEY: optionalSecret,
  NASA_FIRMS_MAP_KEY: optionalSecret,
  NOAA_NCEI_TOKEN: optionalSecret,
  GFW_API_KEY: optionalSecret,
  EMBER_API_KEY: optionalSecret,
  /** Comma-separated source ids to switch off, e.g. "nasa-power,owid" */
  DISABLED_SOURCES: z
    .string()
    .optional()
    .transform((v) => new Set((v ?? "").split(",").map((s) => s.trim()).filter(Boolean))),
});

export type ServerEnv = z.infer<typeof EnvSchema>;

let cached: ServerEnv | undefined;
export function serverEnv(): ServerEnv {
  if (!cached) {
    const r = EnvSchema.safeParse(process.env);
    if (!r.success) throw new Error(`Invalid server environment: ${r.error.issues.map((i) => i.path.join(".")).join(", ")}`);
    cached = r.data;
  }
  return cached;
}
