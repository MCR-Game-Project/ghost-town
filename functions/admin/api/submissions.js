// The submissions table: every photo with its status, sortable and filterable.
// GET /admin/api/submissions?status=all|pending|approved|denied&q=text&building=id
//   &rendering=none|requested|ready|accepted|rejected|cancelled
//   &sort=created|building|year|address|view|email|status|size|decided&dir=asc|desc&limit=50&offset=0
import { handle, json, ensureSchema, purgeOldDenied, creditLine, requirePerson, photoView } from "../../../server/lib.js";

const SORTS = {
  created: "s.created_at",
  building: "s.building_name COLLATE NOCASE",
  year: "s.year_text COLLATE NOCASE",
  address: "s.street_address COLLATE NOCASE",
  view: "s.view COLLATE NOCASE",
  email: "b.email",
  status: "s.status",
  size: "s.bytes",
  decided: "s.decided_at",
};

export const onRequestGet = handle(async ({ request, env, data }) => {
  requirePerson(data);
  await ensureSchema(env);
  await purgeOldDenied(env);
  const url = new URL(request.url);
  const q = url.searchParams;
  const where = [];
  const args = [];
  const status = q.get("status") || "all";
  if (["pending", "approved", "denied"].includes(status)) {
    where.push("s.status = ?");
    args.push(status);
  }
  const text = (q.get("q") || "").trim().slice(0, 80);
  if (text) {
    const like = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push(
      `(s.building_name LIKE ? ESCAPE '\\' OR s.note LIKE ? ESCAPE '\\' OR s.year_text LIKE ? ESCAPE '\\'
        OR IFNULL(s.street_address, '') LIKE ? ESCAPE '\\'
        OR b.email LIKE ? ESCAPE '\\' OR b.credit_name LIKE ? ESCAPE '\\' OR s.admin_note LIKE ? ESCAPE '\\')`,
    );
    args.push(like, like, like, like, like, like, like);
  }
  const building = (q.get("building") || "").slice(0, 80);
  if (building) {
    where.push("s.building_id = ?");
    args.push(building);
  }
  const view = photoView(q.get("view"));
  if (view) {
    where.push("IFNULL(s.view, 'exterior') = ?");
    args.push(view);
  }
  const rendering = q.get("rendering") || "";
  if (rendering === "none") where.push("r.id IS NULL");
  else if (["requested", "ready", "accepted", "rejected", "cancelled"].includes(rendering)) {
    where.push("r.status = ?");
    args.push(rendering);
  }
  const sort = SORTS[q.get("sort")] || SORTS.created;
  const dir = q.get("dir") === "asc" ? "ASC" : "DESC";
  const limit = Math.min(100, Math.max(1, Number(q.get("limit")) || 50));
  const offset = Math.max(0, Number(q.get("offset")) || 0);
  const from = `FROM submissions s JOIN batches b ON b.id = s.batch_id
                LEFT JOIN contributors c ON c.email = b.email
                LEFT JOIN renderings r ON r.submission_id = s.id
                ${where.length ? `WHERE ${where.join(" AND ")}` : ""}`;
  const total = await env.DB.prepare(`SELECT COUNT(*) AS n ${from}`).bind(...args).first();
  const counts = await env.DB.prepare("SELECT status, COUNT(*) AS n FROM submissions GROUP BY status").all();
  const rows = await env.DB.prepare(
    `SELECT s.*, b.email, b.credit_name, b.id AS batch, c.batch_size, r.id AS rendering_id, r.status AS rendering_status
     ${from} ORDER BY ${sort} ${dir}, s.created_at DESC, s.id LIMIT ? OFFSET ?`,
  ).bind(...args, limit, offset).all();
  const tally = { pending: 0, approved: 0, denied: 0 };
  for (const row of counts.results) tally[row.status] = row.n;
  return json({
    total: total.n,
    limit,
    offset,
    tally,
    rows: rows.results.map((row) => ({
      id: row.id,
      batchId: row.batch,
      buildingId: row.building_id,
      building: row.building_name,
      year: row.year_text,
      address: row.street_address || "",
      view: photoView(row.view) || "exterior",
      note: row.note,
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
      renderingId: row.rendering_id,
      renderingStatus: row.rendering_status,
    })),
  });
});
