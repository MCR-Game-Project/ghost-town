// Advertisers report data and add/edit.
// GET  /admin/api/advertisers            -> { ready, advertisers: [{ ..., schools: [...] }], schools: [...] }
// POST /admin/api/advertisers            body { id?, name, contact, town, county, notes, school_ids?: [] }
//   school_ids is optional: when it is not sent, the stored advertiser_schools links are left as they are.
// Sits behind functions/admin/api/_middleware.js (the admin sign-in). Person only.
import { handle, json, requirePerson } from "../../../server/lib.js";
import { requireDb, tablesReady, cleanAdvertiser, listAdvertisers, listSchools, saveAdvertiser } from "../../../server/advertisers.js";

export const onRequestGet = handle(async ({ env, data }) => {
  requirePerson(data);
  requireDb(env);
  if (!(await tablesReady(env))) return json({ ready: false, advertisers: [], schools: [] });
  const [advertisers, schools] = await Promise.all([listAdvertisers(env), listSchools(env)]);
  return json({ ready: true, advertisers, schools });
});

export const onRequestPost = handle(async ({ request, env, data }) => {
  requirePerson(data);
  requireDb(env);
  if (!(await tablesReady(env))) return json({ error: "The advertiser tables have not been set up yet." }, 503);
  const body = await request.json().catch(() => ({}));
  const id = await saveAdvertiser(env, cleanAdvertiser(body));
  return json({ ok: true, id });
});
