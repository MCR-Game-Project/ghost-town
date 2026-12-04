// Approve, deny, or approve with a note. Body: { id, action: "approve"|"deny", note }
// Approving also opens a rendering request (a before/after picture of the 3D
// building, made from the photo). Denying cancels any request still open.
import {
  handle, json, HttpError, ensureSchema, cleanText, settleBatch, requirePerson, randomId, now, town, photoView,
} from "../../../server/lib.js";

export const onRequestPost = handle(async ({ request, env, data }) => {
  const who = requirePerson(data);
  await ensureSchema(env);
  const body = await request.json().catch(() => ({}));
  const id = cleanText(body.id, 64);
  const note = cleanText(body.note, 500);
  if (body.action !== "approve" && body.action !== "deny") throw new HttpError(400, "Choose approve or deny.");
  if (body.action === "deny" && !note) throw new HttpError(400, "Please give a short reason for the denial.");
  const row = await env.DB.prepare("SELECT batch_id, building_id, view FROM submissions WHERE id = ?").bind(id).first();
  if (!row) throw new HttpError(404, "That photo is no longer in the queue.");
  const approve = body.action === "approve";
  await env.DB.prepare(
    "UPDATE submissions SET status = ?, admin_note = ?, decided_by = ?, decided_at = ? WHERE id = ?",
  ).bind(approve ? "approved" : "denied", note || null, who, now(), id).run();

  let rendering = null;
  const existing = await env.DB.prepare("SELECT id, status FROM renderings WHERE submission_id = ?").bind(id).first();
  if (approve && row.building_id !== "unknown" && photoView(row.view) !== "interior") {
    if (!existing) {
      const renderingId = randomId();
      const t = now();
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO renderings (id, submission_id, town, building_id, status, round, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'requested', 1, ?, ?)`,
        ).bind(renderingId, id, town(env), row.building_id, t, t),
        env.DB.prepare(
          "INSERT INTO rendering_notes (id, rendering_id, round, kind, note, by, at) VALUES (?, ?, 1, 'requested', ?, ?, ?)",
        ).bind(randomId(), renderingId, note || null, who, t),
      ]);
      rendering = { id: renderingId, status: "requested" };
    } else if (existing.status === "cancelled") {
      await env.DB.prepare("UPDATE renderings SET status = 'requested', updated_at = ? WHERE id = ?").bind(now(), existing.id).run();
      rendering = { id: existing.id, status: "requested" };
    } else {
      rendering = { id: existing.id, status: existing.status };
    }
  } else if (!approve && existing && (existing.status === "requested" || existing.status === "ready")) {
    await env.DB.batch([
      env.DB.prepare("UPDATE renderings SET status = 'cancelled', updated_at = ? WHERE id = ?").bind(now(), existing.id),
      env.DB.prepare(
        "INSERT INTO rendering_notes (id, rendering_id, round, kind, note, by, at) SELECT ?, id, round, 'cancelled', ?, ?, ? FROM renderings WHERE id = ?",
      ).bind(randomId(), "Photo denied.", who, now(), existing.id),
    ]);
    rendering = { id: existing.id, status: "cancelled" };
  }
  const settled = await settleBatch(env, row.batch_id);
  return json({ ok: true, settled, rendering });
});
