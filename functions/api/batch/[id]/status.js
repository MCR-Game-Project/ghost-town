// Lets a contributor check their own batch with the private link they were given.
import { handle, json, HttpError, ensureSchema, sha256 } from "../../../../server/lib.js";

export const onRequestGet = handle(async ({ request, env, params }) => {
  await ensureSchema(env);
  const key = new URL(request.url).searchParams.get("key") || "";
  const batch = await env.DB.prepare("SELECT * FROM batches WHERE id = ?").bind(String(params.id)).first();
  if (!batch || batch.key_hash !== (await sha256(key))) throw new HttpError(403, "This status link is not valid.");
  const rows = await env.DB.prepare(
    "SELECT building_name, year_text, street_address, view, status, admin_note FROM submissions WHERE batch_id = ? ORDER BY created_at",
  ).bind(batch.id).all();
  const contributor = await env.DB.prepare("SELECT batch_size FROM contributors WHERE email = ?").bind(batch.email).first();
  return json({
    photos: rows.results.map((row) => ({
      building: row.building_name || "Building not given",
      year: row.year_text,
      address: row.street_address || "",
      view: row.view || "exterior",
      status: row.status,
      note: row.admin_note,
    })),
    batchLimit: contributor?.batch_size,
  });
});
