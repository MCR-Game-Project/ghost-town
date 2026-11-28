const base = import.meta.env.BASE_URL;
const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function picture(item) {
  const box = el("div", "pic");
  if (item.mime === "image/heic") {
    const link = el("a", "", "HEIC photo: open or download to view");
    link.href = `${base}${item.imageUrl.replace(/^\//, "")}`;
    link.target = "_blank";
    box.append(link);
  } else {
    const img = el("img");
    img.loading = "lazy";
    img.alt = `Photo of ${item.building}`;
    img.src = `${base}${item.imageUrl.replace(/^\//, "")}`;
    const link = el("a");
    link.href = img.src;
    link.target = "_blank";
    link.append(img);
    box.append(link);
  }
  return box;
}

function details(item) {
  const box = el("div", "info");
  box.append(el("h3", "", item.building));
  box.append(el("p", "", `Year or era: ${item.year || "not given"}`));
  if (item.note) box.append(el("p", "", `Note: ${item.note}`));
  box.append(el("p", "", item.credit));
  box.append(
    el(
      "p",
      "meta",
      `From ${item.email} · batch limit now ${item.batchLimit} · ${(item.bytes / 1048576).toFixed(1)} MB · ` +
        `${item.gpsRemoved ? "location data removed" : "no location data found"} · building id ${item.buildingId} · ` +
        `sent ${new Date(item.createdAt).toLocaleString()}`,
    ),
  );
  return box;
}

async function decide(item, action, note, row) {
  for (const b of row.querySelectorAll("button")) b.disabled = true;
  try {
    const response = await fetch(`${base}admin/api/decide`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: item.id, action, note }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "That did not save.");
    if (data.settled) {
      showError(`Batch finished: ${data.settled.approved} approved, ${data.settled.denied} denied. That person's batch size went from ${data.settled.before} to ${data.settled.after}.`);
    }
    await load();
  } catch (error) {
    showError(error.message);
    for (const b of row.querySelectorAll("button")) b.disabled = false;
  }
}

function pendingRow(item) {
  const row = el("li", "item");
  const info = details(item);
  const note = el("textarea");
  note.rows = 2;
  note.maxLength = 500;
  note.placeholder = "Note (shown with the photo if you approve with a note; required reason if you deny)";
  const actions = el("div", "actions");
  const approve = el("button", "ok", "Approve");
  const approveNote = el("button", "ok", "Approve with note");
  const deny = el("button", "", "Deny");
  for (const b of [approve, approveNote, deny]) b.type = "button";
  approve.addEventListener("click", () => decide(item, "approve", "", row));
  approveNote.addEventListener("click", () => {
    if (!note.value.trim()) return showError("Type the note first, then press Approve with note."), note.focus();
    decide(item, "approve", note.value.trim(), row);
  });
  deny.addEventListener("click", () => {
    if (!note.value.trim()) return showError("Type a short reason first, then press Deny."), note.focus();
    decide(item, "deny", note.value.trim(), row);
  });
  actions.append(approve, approveNote, deny);
  info.append(note, actions);
  row.append(picture(item), info);
  return row;
}

function recentRow(item) {
  const row = el("li", "item");
  const info = details(item);
  const status = el("p", `status ${item.status}`, `${item.status === "approved" ? "Approved" : "Denied"} by ${item.decidedBy} · ${new Date(item.decidedAt).toLocaleString()}`);
  info.prepend(status);
  if (item.adminNote) info.append(el("p", "", `Reviewer note: ${item.adminNote}`));
  row.append(picture(item), info);
  return row;
}

function showError(message) {
  $("error").textContent = message;
  $("error").hidden = !message;
}

async function load() {
  const response = await fetch(`${base}admin/api/queue`, { cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    $("who").textContent = data.error || "You are not signed in as an administrator.";
    return;
  }
  $("who").textContent = `Signed in as ${data.you}.`;
  $("pending-count").textContent = `(${data.pending.length})`;
  $("pending").replaceChildren(...data.pending.map(pendingRow));
  if (!data.pending.length) $("pending").append(el("li", "hint", "Nothing is waiting. All caught up."));
  $("recent").replaceChildren(...data.recent.map(recentRow));
  if (!data.recent.length) $("recent").append(el("li", "hint", "No decisions yet."));
}

$("refresh").addEventListener("click", () => {
  showError("");
  load();
});
load().catch((error) => showError(error.message));
