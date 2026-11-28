// Approved photos for one building, with their donor credit. Public.
import { handle, json, HttpError, ensureSchema, validBuildingId, creditLine, town } from "../../../server/lib.js";

export const onRequestGet = handle(async ({ env, params }) => {
  const id = validBuildingId(String(params.id));
  if (!id) throw new HttpError(400, "Unknown building.");
  if (!env.DB) return json({ photos: [] }, 200, { "cache-control": "public, max-age=60" });
  await ensureSchema(env);
  const rows = await env.DB.prepare(
    `SELECT s.id, s.year_text, s.note, s.admin_note, s.decided_at, b.credit_name
     FROM submissions s JOIN batches b ON b.id = s.batch_id
     WHERE s.town = ? AND s.building_id = ? AND s.status = 'approved'
     ORDER BY s.year_text IS NULL, s.year_text, s.decided_at`,
  ).bind(town(env), id).all();
  return json(
    {
      photos: rows.results.map((row) => ({
        url: `/api/image/${row.id}`,
        year: row.year_text,
        note: row.note,
        reviewerNote: row.admin_note,
        credit: creditLine(row.credit_name),
      })),
    },
    200,
    { "cache-control": "public, max-age=60" },
  );
});
