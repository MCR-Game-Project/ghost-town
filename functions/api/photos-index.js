// Which buildings have approved photos, so the walk only asks about those. Public.
import { handle, json, ensureSchema, town, photoView } from "../../server/lib.js";

export const onRequestGet = handle(async ({ env }) => {
  const cache = { "cache-control": "public, max-age=60" };
  if (!env.DB) return json({ buildings: {} }, 200, cache);
  await ensureSchema(env);
  const rows = await env.DB.prepare(
    "SELECT building_id, view, COUNT(*) AS n FROM submissions WHERE town = ? AND status = 'approved' GROUP BY building_id, view",
  ).bind(town(env)).all();
  const buildings = {};
  const albums = {};
  for (const row of rows.results) {
    const view = photoView(row.view) || "exterior";
    buildings[row.building_id] = (buildings[row.building_id] || 0) + row.n;
    const album = albums[row.building_id] || { interior: 0, exterior: 0 };
    album[view] += row.n;
    albums[row.building_id] = album;
  }
  return json({ buildings, albums }, 200, cache);
});
