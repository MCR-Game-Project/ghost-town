import { handle, HttpError, ensureSchema, photoStore } from "../../../../../../server/lib.js";

export const onRequestGet = handle(async ({ env, params }) => {
  await ensureSchema(env);
  const which = String(params.which);
  if (which !== "before" && which !== "after") throw new HttpError(404, "Not found.");
  const row = await env.DB.prepare("SELECT before_key, after_key FROM renderings WHERE id = ?").bind(String(params.id).slice(0, 64)).first();
  const key = row && (which === "before" ? row.before_key : row.after_key);
  if (!key) throw new HttpError(404, "Not found.");
  const body = await photoStore(env)?.get(key);
  if (!body) throw new HttpError(404, "Not found.");
  return new Response(body, {
    headers: { "content-type": "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
});
