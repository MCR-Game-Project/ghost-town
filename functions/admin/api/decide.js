// Approve, deny, or approve with a note. Body: { id, action: "approve"|"deny", note }
import { handle, json, HttpError, ensureSchema, cleanText, settleBatch, now } from "../../../server/lib.js";

export const onRequestPost = handle(async ({ request, env, data }) => {
  await ensureSchema(env);
  const body = await request.json().catch(() => ({}));
  const id = cleanText(body.id, 64);
  const note = cleanText(body.note, 500);
  if (body.action !== "approve" && body.action !== "deny") throw new HttpError(400, "Choose approve or deny.");
  if (body.action === "deny" && !note) throw new HttpError(400, "Please give a short reason for the denial.");
  const row = await env.DB.prepare("SELECT batch_id FROM submissions WHERE id = ?").bind(id).first();
  if (!row) throw new HttpError(404, "That photo is no longer in the queue.");
  await env.DB.prepare(
    "UPDATE submissions SET status = ?, admin_note = ?, decided_by = ?, decided_at = ? WHERE id = ?",
  ).bind(body.action === "approve" ? "approved" : "denied", note || null, data.adminEmail, now(), id).run();
  const settled = await settleBatch(env, row.batch_id);
  return json({ ok: true, settled });
});
