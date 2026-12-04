// Approved photos for one building, with their donor credit. Public.
import { handle, json, HttpError, ensureSchema, validBuildingId, creditLine, town, photoView } from "../../../server/lib.js";
import { sortPhotosNewestFirst } from "../../../src/photo-year.js";

export const onRequestGet = handle(async ({ env, params }) => {
  const id = validBuildingId(String(params.id));
  if (!id) throw new HttpError(400, "Unknown building.");
  if (!env.DB) return json({ photos: [] }, 200, { "cache-control": "public, max-age=60" });
  await ensureSchema(env);
  const rows = await env.DB.prepare(
    `SELECT s.id, s.year_text, s.note, s.admin_note, s.decided_at, s.view, b.credit_name
     FROM submissions s JOIN batches b ON b.id = s.batch_id
     WHERE s.town = ? AND s.building_id = ? AND s.status = 'approved'
     ORDER BY s.created_at`,
  ).bind(town(env), id).all();
  const photos = sortPhotosNewestFirst(rows.results.map((row) => ({
    id: row.id,
    url: `/api/image/${row.id}`,
    year: row.year_text || "",
    note: row.note || "",
    reviewerNote: row.admin_note || "",
    credit: creditLine(row.credit_name),
    view: photoView(row.view) || "exterior",
  })));
  const interior = photos.filter((p) => p.view === "interior");
  const exterior = photos.filter((p) => p.view === "exterior");
  return json(
    { photos, interior, exterior },
    200,
    { "cache-control": "public, max-age=60" },
  );
});
