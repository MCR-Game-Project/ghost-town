// Upload one photo into an open batch. Body: multipart form with
// key, photo (file), building_id, building_name, address, year, note.
// The photo must already be a JPEG of at most 250 KB (260 KB accepted).
import {
  handle, json, HttpError, ensureSchema, cleanText, validBuildingId, randomId, sha256, now,
  MAX_ACCEPT_BYTES, BATCH_UPLOAD_HOURS, photoStore, photoView,
} from "../../../../server/lib.js";
import { photoKind, stripGps } from "../../../../src/exif-strip.js";

export const onRequestPost = handle(async ({ request, env, params }) => {
  await ensureSchema(env);
  const length = Number(request.headers.get("content-length") || 0);
  if (length > MAX_ACCEPT_BYTES + 64 * 1024) throw new HttpError(413, "That photo is larger than 250 KB.");
  const form = await request.formData();
  const batch = await env.DB.prepare("SELECT * FROM batches WHERE id = ?").bind(String(params.id)).first();
  if (!batch || batch.key_hash !== (await sha256(String(form.get("key") || "")))) {
    throw new HttpError(403, "This upload link is not valid. Please start again.");
  }
  if (batch.status !== "open" || Date.parse(batch.created_at) < Date.now() - BATCH_UPLOAD_HOURS * 3600e3) {
    throw new HttpError(409, "This batch is already closed. Please start a new one.");
  }
  if (batch.uploaded >= batch.planned) throw new HttpError(409, `This batch already has ${batch.planned} photos.`);

  const buildingId = validBuildingId(form.get("building_id"));
  const buildingName = cleanText(form.get("building_name"), 160);
  if (!buildingId || !buildingName) throw new HttpError(400, "Please choose which building the photo shows.");
  const note = cleanText(form.get("note"), 1500);
  if (buildingId === "unknown" && !note) throw new HttpError(400, "If you are not sure of the building, please describe where it was in the note.");
  const year = cleanText(form.get("year"), 40);
  const address = cleanText(form.get("address") || form.get("street_address"), 120);
  if (buildingId === "unknown" && !address) {
    throw new HttpError(400, "Please enter the street address where this photo was taken, e.g. 123 E Main St.");
  }
  // Older clients and tests may omit view; those photos are stored as exterior.
  const rawView = form.get("view") ?? form.get("taken");
  const view = rawView == null || String(rawView).trim() === "" ? "exterior" : photoView(rawView);
  if (!view) throw new HttpError(400, "Please say whether this photo was taken inside or outside the building.");

  const file = form.get("photo");
  if (!file || typeof file === "string") throw new HttpError(400, "No photo arrived.");
  if (file.size > MAX_ACCEPT_BYTES) throw new HttpError(413, "That photo is larger than 250 KB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = photoKind(bytes);
  if (!kind || kind.ext !== "jpg") throw new HttpError(415, "Only JPEG photos can be uploaded.");
  const gpsRemoved = stripGps(bytes) ? 1 : 0;

  // Count this photo first so two uploads at once cannot exceed the batch.
  const claim = await env.DB.prepare(
    "UPDATE batches SET uploaded = uploaded + 1 WHERE id = ? AND uploaded < planned",
  ).bind(batch.id).run();
  if (!claim.meta.changes) throw new HttpError(409, `This batch already has ${batch.planned} photos.`);

  const id = randomId();
  const r2Key = `${batch.town}/${id}.jpg`;
  await photoStore(env).put(r2Key, bytes, "image/jpeg");
  await env.DB.prepare(
    `INSERT INTO submissions (id, batch_id, town, building_id, building_name, year_text, note, street_address, view, r2_key, mime, bytes, gps_removed, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, batch.id, batch.town, buildingId, buildingName, year || null, note || null, address || null, view, r2Key, "image/jpeg", bytes.length, gpsRemoved, now()).run();
  return json({ id, gpsRemoved: Boolean(gpsRemoved), bytes: bytes.length, address: address || "", view });
});
