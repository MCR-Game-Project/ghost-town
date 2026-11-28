// Serves a photo only after it has been approved.
import { handle, HttpError, ensureSchema, photoStore } from "../../../server/lib.js";

export const onRequestGet = handle(async ({ env, params }) => {
  await ensureSchema(env);
  const row = await env.DB.prepare("SELECT r2_key, mime FROM submissions WHERE id = ? AND status = 'approved'")
    .bind(String(params.id).slice(0, 64)).first();
  if (!row) throw new HttpError(404, "Not found.");
  const body = await photoStore(env)?.get(row.r2_key);
  if (!body) throw new HttpError(404, "Not found.");
  return new Response(body, {
    headers: {
      "content-type": row.mime,
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
});
