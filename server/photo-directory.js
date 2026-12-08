// Photo Directory: the approved photos whose drawing (rendering) has been accepted,
// with who gave it and when. Read only.
// Used by /admin/api/photo-directory. It makes no changes to the database.
import { creditLine } from "./lib.js";

export const DIRECTORY_LIMIT = 5000;

// Only photos that are approved AND have an accepted rendering. Photos that are still
// waiting, have a drawing that is requested, ready, rejected or cancelled, or have no
// drawing at all are left out. EXISTS is used (not a join) so a photo is listed once.
export async function listApprovedPhotos(env) {
  const rows = await env.DB.prepare(
    `SELECT s.id, s.town, s.building_id, s.building_name, s.street_address, s.year_text, s.view,
            s.created_at, s.decided_at, b.credit_name, b.email
     FROM submissions s JOIN batches b ON b.id = s.batch_id
     WHERE s.status = 'approved'
       AND EXISTS (SELECT 1 FROM renderings r WHERE r.submission_id = s.id AND r.status = 'accepted')
     ORDER BY s.created_at DESC, s.id LIMIT ?`,
  ).bind(DIRECTORY_LIMIT).all();
  return (rows.results || []).map((row) => ({
    id: row.id,
    town: row.town || "",
    buildingId: row.building_id,
    name: row.building_id === "unknown" ? "" : row.building_name || "",
    address: row.street_address || "",
    year: row.year_text || "",
    view: row.view === "interior" || row.view === "inside" ? "interior" : "exterior",
    donor: row.credit_name || "",
    donorLine: creditLine(row.credit_name),
    email: row.email || "",
    addedAt: row.created_at,
    approvedAt: row.decided_at || "",
    imageUrl: `/admin/api/image/${row.id}`,
  }));
}
