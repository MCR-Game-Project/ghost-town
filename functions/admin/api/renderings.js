// The renderings queue. GET /admin/api/renderings?status=requested|ready|accepted|rejected|cancelled|all
// Open to administrators and to the Access service token (the queue script).
import { handle, json, ensureSchema, creditLine, RENDERING_STATES } from "../../../server/lib.js";

export async function renderingItems(env, whereSql, args, limit = 100) {
  const rows = await env.DB.prepare(
    `SELECT r.*, s.building_name, s.year_text, s.street_address, s.note AS photo_note, s.admin_note AS approval_note, b.credit_name
     FROM renderings r JOIN submissions s ON s.id = r.submission_id JOIN batches b ON b.id = s.batch_id
     ${whereSql} ORDER BY r.updated_at DESC LIMIT ?`,
  ).bind(...args, limit).all();
  const ids = rows.results.map((row) => row.id);
  const notes = ids.length
    ? await env.DB.prepare(
        `SELECT * FROM rendering_notes WHERE rendering_id IN (${ids.map(() => "?").join(",")}) ORDER BY at, rowid`,
      ).bind(...ids).all()
    : { results: [] };
  return rows.results.map((row) => ({
    id: row.id,
    submissionId: row.submission_id,
    buildingId: row.building_id,
    building: row.building_name,
    year: row.year_text,
    address: row.street_address || "",
    photoNote: row.photo_note,
    approvalNote: row.approval_note,
    credit: creditLine(row.credit_name),
    status: row.status,
    round: row.round,
    summary: row.summary,
    branch: row.branch,
    commit: row.commit_sha,
    postedBy: row.posted_by,
    postedAt: row.posted_at,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sourceUrl: `/admin/api/image/${row.submission_id}`,
    beforeUrl: row.before_key ? `/admin/api/rendering/${row.id}/image/before?v=${row.round}-${row.before_bytes}` : null,
    afterUrl: row.after_key ? `/admin/api/rendering/${row.id}/image/after?v=${row.round}-${row.after_bytes}` : null,
    notes: notes.results
      .filter((n) => n.rendering_id === row.id)
      .map((n) => ({ round: n.round, kind: n.kind, note: n.note, by: n.by, at: n.at })),
  }));
}

export const onRequestGet = handle(async ({ request, env }) => {
  await ensureSchema(env);
  const status = new URL(request.url).searchParams.get("status") || "all";
  const items = RENDERING_STATES.includes(status)
    ? await renderingItems(env, "WHERE r.status = ?", [status])
    : await renderingItems(env, "", []);
  const counts = await env.DB.prepare("SELECT status, COUNT(*) AS n FROM renderings GROUP BY status").all();
  const tally = Object.fromEntries(RENDERING_STATES.map((s) => [s, 0]));
  for (const row of counts.results) tally[row.status] = row.n;
  return json({ tally, items });
});
