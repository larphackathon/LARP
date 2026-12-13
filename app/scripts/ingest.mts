// npm run ingest: asks a running Sachet server (npm run dev or start) to ingest and assess the default
// districts. Needs INGEST_SECRET in the environment (same value as the server). Optional: SACHET_URL.
const url = (process.env.SACHET_URL ?? "http://localhost:3000").replace(/\/$/, "");
const secret = process.env.INGEST_SECRET;
if (!secret) {
  console.error("Set INGEST_SECRET (the same value the server uses).");
  process.exit(1);
}
const areas = process.argv.slice(2);
const res = await fetch(`${url}/api/sachet/ingest`, {
  method: "POST",
  headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
  body: JSON.stringify(areas.length ? { areas } : {}),
});
const body = await res.json().catch(() => null);
console.log(res.status, JSON.stringify(body, null, 2));
process.exit(res.ok ? 0 : 1);
