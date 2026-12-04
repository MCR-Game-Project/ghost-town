// Review queue: pending photos first, then the most recent decisions.
import { handle, json, ensureSchema, purgeOldDenied, creditLine, requirePerson, photoView } from "../../../server/lib.js";

export const onRequestGet = handle(async ({ env, data }) => {
  const you = requirePerson(data);
  await ensureSchema(env);
  const purged = await purgeOldDenied(env);
  const select = `SELECT s.*, b.email, b.credit_name, b.allowed, b.planned, b.status AS batch_status,
                  b.created_at AS batch_created, c.batch_size
                  FROM submissions s JOIN batches b ON b.id = s.batch_id
                  LEFT JOIN contributors c ON c.email = b.email`;
  const pending = await env.DB.prepare(`${select} WHERE s.status = 'pending' ORDER BY s.created_at LIMIT 200`).all();
  const recent = await env.DB.prepare(`${select} WHERE s.status != 'pending' ORDER BY s.decided_at DESC LIMIT 40`).all();
  const shape = (row) => ({
    id: row.id,
    batchId: row.batch_id,
    buildingId: row.building_id,
    building: row.building_name,
    year: row.year_text,
    address: row.street_address || "",
    view: photoView(row.view) || "exterior",
    note: row.note,
    mime: row.mime,
    bytes: row.bytes,
    gpsRemoved: Boolean(row.gps_removed),
    status: row.status,
    adminNote: row.admin_note,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at,
    createdAt: row.created_at,
    email: row.email,
    credit: creditLine(row.credit_name),
    batchLimit: row.batch_size,
    imageUrl: `/admin/api/image/${row.id}`,
  });
  return json({ you, purged, pending: pending.results.map(shape), recent: recent.results.map(shape) });
});
