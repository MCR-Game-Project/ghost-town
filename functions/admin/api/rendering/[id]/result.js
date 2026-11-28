// Post the before and after pictures for a rendering request.
// Multipart form: before (JPEG), after (JPEG), summary, branch, commit.
// Each picture must be a JPEG of 250 KB or less. Open to administrators and the
// Access service token. It never deploys anything.
import {
  handle, json, HttpError, ensureSchema, cleanText, readJpegFile, photoStore, randomId, now, actorName,
} from "../../../../../server/lib.js";

export const onRequestPost = handle(async ({ request, env, params, data }) => {
  await ensureSchema(env);
  const store = photoStore(env);
  if (!store) throw new HttpError(503, "No photo storage is set up.");
  const row = await env.DB.prepare("SELECT * FROM renderings WHERE id = ?").bind(String(params.id).slice(0, 64)).first();
  if (!row) throw new HttpError(404, "No such rendering request.");
  if (row.status !== "requested" && row.status !== "ready") {
    throw new HttpError(409, `This request is ${row.status}, so new pictures cannot be posted. Ask for improvement to reopen it.`);
  }
  const form = await request.formData();
  const summary = cleanText(form.get("summary"), 2000);
  const branch = cleanText(form.get("branch"), 120);
  const commit = cleanText(form.get("commit"), 40).toLowerCase();
  if (!summary) throw new HttpError(400, "Please add a short summary of what changed.");
  if (!/^[A-Za-z0-9._\/-]{1,120}$/.test(branch)) throw new HttpError(400, "Please give the branch name.");
  if (!/^[0-9a-f]{7,40}$/.test(commit)) throw new HttpError(400, "Please give the commit (7 to 40 hex characters).");
  const before = await readJpegFile(form.get("before"), "before");
  const after = await readJpegFile(form.get("after"), "after");

  const beforeKey = `${row.town}/render/${row.id}-r${row.round}-before.jpg`;
  const afterKey = `${row.town}/render/${row.id}-r${row.round}-after.jpg`;
  await store.put(beforeKey, before, "image/jpeg");
  await store.put(afterKey, after, "image/jpeg");
  for (const old of [row.before_key, row.after_key]) {
    if (old && old !== beforeKey && old !== afterKey) await store.delete(old);
  }
  const who = actorName(data.admin);
  const t = now();
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE renderings SET status = 'ready', summary = ?, branch = ?, commit_sha = ?, before_key = ?, after_key = ?,
         before_bytes = ?, after_bytes = ?, posted_by = ?, posted_at = ?, updated_at = ? WHERE id = ?`,
    ).bind(summary, branch, commit, beforeKey, afterKey, before.length, after.length, who, t, t, row.id),
    env.DB.prepare(
      "INSERT INTO rendering_notes (id, rendering_id, round, kind, note, by, at) VALUES (?, ?, ?, 'posted', ?, ?, ?)",
    ).bind(randomId(), row.id, row.round, `${summary} (${branch} @ ${commit})`, who, t),
  ]);
  return json({ ok: true, id: row.id, status: "ready", round: row.round, beforeBytes: before.length, afterBytes: after.length });
});
