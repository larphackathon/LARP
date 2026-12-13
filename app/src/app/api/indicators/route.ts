import { INDICATORS, INDICATOR_FAMILIES } from "@/core/indicators";
import { json } from "@/server/api";

/** GET /api/indicators: the indicator catalogue (static; prerendered at build time). */
export async function GET() {
  return json({ families: INDICATOR_FAMILIES, indicators: INDICATORS }, { maxAge: 3600 });
}
