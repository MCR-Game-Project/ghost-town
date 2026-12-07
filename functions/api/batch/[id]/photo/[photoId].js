// Update details on a photo already received in this contributor's batch.
// Body: JSON { key, address?, building_id?, building_name?, year? }
// Only fields that are sent are changed. The batch key is required (the same
// token used to upload). A photo that an administrator has already decided
// cannot be changed.
import {
  handle, json, HttpError, ensureSchema, cleanText, validBuildingId, sha256,
} from "../../../../../server/lib.js";

export const onRequestPost = handle(async ({ request, env, params }) => {
  await ensureSchema(env);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") throw new HttpError(400, "The form did not arrive. Please try again.");

  const batch = await env.DB.prepare("SELECT * FROM batches WHERE id = ?").bind(String(params.id)).first();
  if (!batch || batch.key_hash !== (await sha256(String(body.key || "")))) {
    throw new HttpError(403, "This upload link is not valid.");
  }

  const photoId = cleanText(String(params.photoId || ""), 64);
  const row = await env.DB.prepare(
    "SELECT * FROM submissions WHERE id = ? AND batch_id = ?",
  ).bind(photoId, batch.id).first();
  if (!row) throw new HttpError(404, "That photo is not in this batch.");
  if (row.status !== "pending") {
    throw new HttpError(409, "This photo has already been reviewed, so it cannot be changed.");
  }

  const sets = [];
  const binds = [];
  if ("address" in body || "street_address" in body) {
    sets.push("street_address = ?");
    binds.push(cleanText(body.address || body.street_address || "", 120) || null);
  }
  if ("building_id" in body || "building_name" in body) {
    let buildingId = row.building_id;
    if ("building_id" in body) {
      const raw = cleanText(body.building_id, 80);
      if (!raw) buildingId = "unknown";
      else {
        buildingId = validBuildingId(raw);
        if (!buildingId) throw new HttpError(400, "Please choose a building from the list, or leave it blank.");
      }
    }
    const name = "building_name" in body
      ? cleanText(body.building_name, 160)
      : (buildingId === "unknown" ? "" : row.building_name);
    sets.push("building_id = ?");
    binds.push(buildingId);
    sets.push("building_name = ?");
    binds.push(name);
  }
  if ("year" in body) {
    sets.push("year_text = ?");
    binds.push(cleanText(body.year, 40) || null);
  }
  if (!sets.length) throw new HttpError(400, "Nothing to update.");

  const result = await env.DB.prepare(
    `UPDATE submissions SET ${sets.join(", ")} WHERE id = ? AND batch_id = ? AND status = 'pending'`,
  ).bind(...binds, photoId, batch.id).run();
  if (!result.meta.changes) {
    throw new HttpError(409, "This photo has already been reviewed, so it cannot be changed.");
  }

  const updated = await env.DB.prepare(
    "SELECT id, building_id, building_name, year_text, street_address, view, status FROM submissions WHERE id = ?",
  ).bind(photoId).first();
  return json({
    id: updated.id,
    buildingId: updated.building_id,
    building: updated.building_name || "",
    year: updated.year_text || "",
    address: updated.street_address || "",
    view: updated.view || "exterior",
    status: updated.status,
  });
});
