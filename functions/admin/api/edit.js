// Change fields on a submission after it has been sent, including after
// approval. Body: { id, view: "interior"|"exterior" }. Person only.
import {
  handle, json, HttpError, ensureSchema, cleanText, requirePerson, randomId, now, town,
  photoView, requiredPhotoView,
} from "../../../server/lib.js";

export const onRequestPost = handle(async ({ request, env, data }) => {
  const who = requirePerson(data);
  await ensureSchema(env);
  const body = await request.json().catch(() => ({}));
  const id = cleanText(body.id, 64);
  if (!id) throw new HttpError(400, "Missing photo.");
  const view = requiredPhotoView(body.view);
  const row = await env.DB.prepare("SELECT id, batch_id, building_id, status, view FROM submissions WHERE id = ?").bind(id).first();
  if (!row) throw new HttpError(404, "That photo is no longer in the queue.");
  const before = photoView(row.view) || "exterior";
  await env.DB.prepare("UPDATE submissions SET view = ? WHERE id = ?").bind(view, id).run();

  let rendering = null;
  const existing = await env.DB.prepare("SELECT id, status FROM renderings WHERE submission_id = ?").bind(id).first();
  const known = row.building_id && row.building_id !== "unknown";
  if (view === "interior" && existing && (existing.status === "requested" || existing.status === "ready")) {
    await env.DB.batch([
      env.DB.prepare("UPDATE renderings SET status = 'cancelled', updated_at = ? WHERE id = ?").bind(now(), existing.id),
      env.DB.prepare(
        "INSERT INTO rendering_notes (id, rendering_id, round, kind, note, by, at) SELECT ?, id, round, 'cancelled', ?, ?, ? FROM renderings WHERE id = ?",
      ).bind(randomId(), "Marked as an inside photo.", who, now(), existing.id),
    ]);
    rendering = { id: existing.id, status: "cancelled" };
  } else if (view === "exterior" && row.status === "approved" && known && !existing) {
    const renderingId = randomId();
    const t = now();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO renderings (id, submission_id, town, building_id, status, round, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'requested', 1, ?, ?)`,
      ).bind(renderingId, id, town(env), row.building_id, t, t),
      env.DB.prepare(
        "INSERT INTO rendering_notes (id, rendering_id, round, kind, note, by, at) VALUES (?, ?, 1, 'requested', ?, ?, ?)",
      ).bind(randomId(), renderingId, "Marked as an outside photo.", who, t),
    ]);
    rendering = { id: renderingId, status: "requested" };
  } else if (view === "exterior" && row.status === "approved" && known && existing?.status === "cancelled") {
    await env.DB.prepare("UPDATE renderings SET status = 'requested', updated_at = ? WHERE id = ?").bind(now(), existing.id).run();
    rendering = { id: existing.id, status: "requested" };
  } else if (existing) {
    rendering = { id: existing.id, status: existing.status };
  }
  return json({ ok: true, id, view, was: before, rendering });
});
