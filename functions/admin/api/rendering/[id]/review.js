// Review a rendering that is ready. Body: { action: "accept"|"reject"|"improve", note }
// "improve" needs a note and reopens the request for another round.
// Accepting does NOT deploy anything. It only records the decision.
import {
  handle, json, HttpError, ensureSchema, cleanText, requirePerson, randomId, now,
} from "../../../../../server/lib.js";

export const onRequestPost = handle(async ({ request, env, params, data }) => {
  const who = requirePerson(data);
  await ensureSchema(env);
  const body = await request.json().catch(() => ({}));
  const note = cleanText(body.note, 1000);
  if (!["accept", "reject", "improve"].includes(body.action)) throw new HttpError(400, "Choose accept, reject, or improve.");
  if (body.action === "improve" && !note) throw new HttpError(400, "Please say what should be improved.");
  const row = await env.DB.prepare("SELECT * FROM renderings WHERE id = ?").bind(String(params.id).slice(0, 64)).first();
  if (!row) throw new HttpError(404, "No such rendering request.");
  if (row.status !== "ready") throw new HttpError(409, `This request is ${row.status}. Only a rendering that is ready can be reviewed.`);
  const t = now();
  const note1 = env.DB.prepare(
    "INSERT INTO rendering_notes (id, rendering_id, round, kind, note, by, at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  if (body.action === "improve") {
    await env.DB.batch([
      env.DB.prepare("UPDATE renderings SET status = 'requested', round = round + 1, updated_at = ? WHERE id = ?").bind(t, row.id),
      note1.bind(randomId(), row.id, row.round, "improve", note, who, t),
    ]);
    return json({ ok: true, status: "requested", round: row.round + 1 });
  }
  const status = body.action === "accept" ? "accepted" : "rejected";
  await env.DB.batch([
    env.DB.prepare("UPDATE renderings SET status = ?, decided_by = ?, decided_at = ?, updated_at = ? WHERE id = ?").bind(status, who, t, t, row.id),
    note1.bind(randomId(), row.id, row.round, body.action, note || null, who, t),
  ]);
  return json({ ok: true, status, round: row.round, deployed: false });
});
