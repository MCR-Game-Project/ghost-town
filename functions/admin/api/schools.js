// Schools that advertisers can be tied to.
// POST /admin/api/schools   body { id?, name, town, county }  (no id adds a school, an id edits it)
// The list of schools comes back with GET /admin/api/advertisers.
// Sits behind functions/admin/api/_middleware.js (the admin sign-in). Person only.
import { handle, json, requirePerson } from "../../../server/lib.js";
import { requireDb, tablesReady, cleanSchool, saveSchool } from "../../../server/advertisers.js";

export const onRequestPost = handle(async ({ request, env, data }) => {
  requirePerson(data);
  requireDb(env);
  if (!(await tablesReady(env))) return json({ error: "The advertiser tables have not been set up yet." }, 503);
  const body = await request.json().catch(() => ({}));
  const id = await saveSchool(env, cleanSchool(body));
  return json({ ok: true, id });
});
