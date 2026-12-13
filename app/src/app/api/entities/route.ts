import { listCountries } from "@/services/intelligence";
import { json, rateLimited, tooMany } from "@/server/api";

/** GET /api/entities: countries (and the world aggregate) present in the Our World in Data CO₂ dataset, for searchable selections. */
export async function GET(req: Request) {
  if (rateLimited(req)) return tooMany();
  const r = await listCountries();
  return json(r, { maxAge: r.status === "ok" ? 86400 : undefined });
}
