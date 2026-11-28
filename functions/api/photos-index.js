// Which buildings have approved photos, so the walk only asks about those. Public.
import { handle, json, ensureSchema, town } from "../../server/lib.js";

export const onRequestGet = handle(async ({ env }) => {
  const cache = { "cache-control": "public, max-age=60" };
  if (!env.DB) return json({ buildings: {} }, 200, cache);
  await ensureSchema(env);
  const rows = await env.DB.prepare(
    "SELECT building_id, COUNT(*) AS n FROM submissions WHERE town = ? AND status = 'approved' GROUP BY building_id",
  ).bind(town(env)).all();
  const buildings = {};
  for (const row of rows.results) buildings[row.building_id] = row.n;
  return json({ buildings }, 200, cache);
});
