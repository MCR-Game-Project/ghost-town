import { handle, json, HttpError, ensureSchema } from "../../../../../server/lib.js";
import { renderingItems } from "../../renderings.js";

export const onRequestGet = handle(async ({ env, params }) => {
  await ensureSchema(env);
  const [item] = await renderingItems(env, "WHERE r.id = ?", [String(params.id).slice(0, 64)], 1);
  if (!item) throw new HttpError(404, "No such rendering request.");
  return json(item);
});
