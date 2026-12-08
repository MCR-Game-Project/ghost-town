// Change fields on a submission after it has been sent, including after
// approval. Body: { id, view?: "interior"|"exterior", address?, building_id?,
// building_name?, year? }. Only the fields that are sent are changed.
// Person only.
//
// Address, building and year are cleaned the same way as the contributor's
// follow-up on the upload page (address up to 120 characters, building name up
// to 160, year up to 40, a blank building is stored as "unknown").
//
// Rendering rules:
// - Inside or outside change: unchanged from before.
// - Approved, outside, building was "unknown" and is now a real building:
//   open a rendering request (or reopen a cancelled one), like an outside change.
// - Building changed on a photo whose rendering is requested or ready: move the
//   rendering to the new building and add a note saying the building changed.
// - Building changed on a rendering that is accepted or rejected: leave that
//   rendering alone (its before/after pictures show the old building).
import {
  handle, json, HttpError, ensureSchema, cleanText, validBuildingId, requirePerson, randomId, now, town,
  photoView, requiredPhotoView,
} from "../../../server/lib.js";

const has = (body, key) => Object.prototype.hasOwnProperty.call(body, key);
const isKnown = (buildingId) => Boolean(buildingId) && buildingId !== "unknown";
const nameOf = (id, name) => (name || "").trim() || (id === "unknown" || !id ? "not sure which building" : id);

export const onRequestPost = handle(async ({ request, env, data }) => {
  const who = requirePerson(data);
  await ensureSchema(env);
  const body = await request.json().catch(() => ({}));
  if (!body || typeof body !== "object") throw new HttpError(400, "The form did not arrive. Please try again.");
  const id = cleanText(body.id, 64);
  if (!id) throw new HttpError(400, "Missing photo.");

  const hasView = has(body, "view");
  const hasAddress = has(body, "address") || has(body, "street_address");
  const hasBuildingId = has(body, "building_id");
  const hasBuildingName = has(body, "building_name");
  const hasYear = has(body, "year");
  if (!hasView && !hasAddress && !hasBuildingId && !hasBuildingName && !hasYear) {
    throw new HttpError(400, "Please say whether this photo was taken inside or outside the building.");
  }
  const view = hasView ? requiredPhotoView(body.view) : null;

  const row = await env.DB.prepare(
    "SELECT id, batch_id, building_id, building_name, year_text, street_address, status, view FROM submissions WHERE id = ?",
  ).bind(id).first();
  if (!row) throw new HttpError(404, "That photo is no longer in the queue.");
  const before = photoView(row.view) || "exterior";

  // ---- Work out the new details (only for fields that were sent) ----
  const sets = [];
  const binds = [];
  if (hasView) {
    sets.push("view = ?");
    binds.push(view);
  }
  let address = row.street_address || "";
  if (hasAddress) {
    address = cleanText(typeof body.address === "string" ? body.address : body.street_address, 120);
    sets.push("street_address = ?");
    binds.push(address || null);
  }
  let buildingId = row.building_id;
  let buildingName = row.building_name || "";
  if (hasBuildingId || hasBuildingName) {
    if (hasBuildingId) {
      const raw = cleanText(body.building_id, 80);
      if (!raw) buildingId = "unknown";
      else {
        buildingId = validBuildingId(raw);
        if (!buildingId) throw new HttpError(400, "Please choose a building from the list, or \"I'm not sure which building\".");
      }
    }
    if (hasBuildingName) buildingName = cleanText(body.building_name, 160);
    else if (buildingId === "unknown" && buildingId !== row.building_id) buildingName = "";
    sets.push("building_id = ?", "building_name = ?");
    binds.push(buildingId, buildingName);
  }
  let year = row.year_text || "";
  if (hasYear) {
    year = cleanText(body.year, 40);
    sets.push("year_text = ?");
    binds.push(year || null);
  }
  if (sets.length) {
    await env.DB.prepare(`UPDATE submissions SET ${sets.join(", ")} WHERE id = ?`).bind(...binds, id).run();
  }

  const finalView = hasView ? view : before;
  const buildingChanged = buildingId !== row.building_id;
  // A rendering may be opened by this edit only for an inside/outside change (as
  // before) or when the building goes from "unknown" to a real building.
  const mayOpen = hasView || (buildingChanged && !isKnown(row.building_id));

  // ---- Rendering ----
  let rendering = null;
  const existing = await env.DB.prepare("SELECT id, status, round, building_id FROM renderings WHERE submission_id = ?").bind(id).first();
  const known = isKnown(buildingId);
  const approved = row.status === "approved";
  const openNote = hasView
    ? "Marked as an outside photo."
    : `Building set by an administrator: ${nameOf(buildingId, buildingName)}.`;

  if (hasView && view === "interior" && existing && (existing.status === "requested" || existing.status === "ready")) {
    await env.DB.batch([
      env.DB.prepare("UPDATE renderings SET status = 'cancelled', updated_at = ? WHERE id = ?").bind(now(), existing.id),
      env.DB.prepare(
        "INSERT INTO rendering_notes (id, rendering_id, round, kind, note, by, at) SELECT ?, id, round, 'cancelled', ?, ?, ? FROM renderings WHERE id = ?",
      ).bind(randomId(), "Marked as an inside photo.", who, now(), existing.id),
    ]);
    rendering = { id: existing.id, status: "cancelled" };
  } else if (finalView === "exterior" && approved && known && !existing && mayOpen) {
    const renderingId = randomId();
    const t = now();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO renderings (id, submission_id, town, building_id, status, round, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'requested', 1, ?, ?)`,
      ).bind(renderingId, id, town(env), buildingId, t, t),
      env.DB.prepare(
        "INSERT INTO rendering_notes (id, rendering_id, round, kind, note, by, at) VALUES (?, ?, 1, 'requested', ?, ?, ?)",
      ).bind(randomId(), renderingId, openNote, who, t),
    ]);
    rendering = { id: renderingId, status: "requested" };
  } else if (finalView === "exterior" && approved && known && existing?.status === "cancelled" && mayOpen) {
    if (hasView && !buildingChanged) {
      // Unchanged from before: reopen a cancelled request, no note.
      await env.DB.prepare("UPDATE renderings SET status = 'requested', updated_at = ? WHERE id = ?").bind(now(), existing.id).run();
    } else {
      const t = now();
      await env.DB.batch([
        env.DB.prepare("UPDATE renderings SET status = 'requested', building_id = ?, updated_at = ? WHERE id = ?").bind(buildingId, t, existing.id),
        env.DB.prepare(
          "INSERT INTO rendering_notes (id, rendering_id, round, kind, note, by, at) SELECT ?, id, round, 'requested', ?, ?, ? FROM renderings WHERE id = ?",
        ).bind(randomId(), openNote, who, t, existing.id),
      ]);
    }
    rendering = { id: existing.id, status: "requested" };
  } else if (existing) {
    rendering = { id: existing.id, status: existing.status };
  }

  // Building changed while a rendering is open: move it, and say so in its notes.
  let buildingNote = null;
  if (buildingChanged && rendering && (rendering.status === "requested" || rendering.status === "ready")
      && existing && ["requested", "ready"].includes(existing.status)) {
    const t = now();
    const text = `The building on this photo was changed by an administrator from ${nameOf(row.building_id, row.building_name)} to ${nameOf(buildingId, buildingName)}.`;
    await env.DB.batch([
      env.DB.prepare("UPDATE renderings SET building_id = ?, updated_at = ? WHERE id = ?").bind(buildingId, t, existing.id),
      env.DB.prepare(
        "INSERT INTO rendering_notes (id, rendering_id, round, kind, note, by, at) SELECT ?, id, round, 'building-changed', ?, ?, ? FROM renderings WHERE id = ?",
      ).bind(randomId(), text, who, t, existing.id),
    ]);
    buildingNote = text;
  }

  return json({
    ok: true,
    id,
    view: finalView,
    was: before,
    address,
    buildingId,
    building: buildingName,
    year,
    rendering,
    buildingNote,
  });
});
