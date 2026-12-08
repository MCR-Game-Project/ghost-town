// Photo Directory data: every approved photo with town, building name, address,
// donor name, donor email and date added.
// GET /admin/api/photo-directory  ->  { total, photos: [...] }
// Read only. Sits behind functions/admin/api/_middleware.js (the admin sign-in). Person only.
import { handle, json, ensureSchema, requirePerson } from "../../../server/lib.js";
import { listApprovedPhotos } from "../../../server/photo-directory.js";

export const onRequestGet = handle(async ({ env, data }) => {
  requirePerson(data);
  await ensureSchema(env);
  const photos = await listApprovedPhotos(env);
  return json({ total: photos.length, photos });
});
