import { handle, json, HttpError, ensureSchema, sha256 } from "../../../../server/lib.js";

export const onRequestPost = handle(async ({ request, env, params }) => {
  await ensureSchema(env);
  const body = await request.json().catch(() => ({}));
  const batch = await env.DB.prepare("SELECT * FROM batches WHERE id = ?").bind(String(params.id)).first();
  if (!batch || batch.key_hash !== (await sha256(String(body.key || "")))) throw new HttpError(403, "This upload link is not valid.");
  if (batch.status === "open") {
    await env.DB.prepare("UPDATE batches SET status = 'submitted' WHERE id = ?").bind(batch.id).run();
  }
  return json({ ok: true, uploaded: batch.uploaded });
});
