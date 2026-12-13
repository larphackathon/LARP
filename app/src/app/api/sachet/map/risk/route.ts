import { z } from "zod";
import { json } from "@/server/api";
import { sachetGet } from "@/server/sachet-api";
import { districtRiskLayer } from "@/services/sachet/map";

/**
 * GET /api/sachet/map/risk: the latest stored assessment state of every district (highest current level and
 * the hazards driving it, or expired, or not assessed). Never fills a gap with "low".
 */
export const GET = sachetGet(z.object({}).strict(), async () => json(await districtRiskLayer()));
