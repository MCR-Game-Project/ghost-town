const base = import.meta.env.BASE_URL;
import { goToSignIn, showSignOut } from "./admin-session.js";
import { loadBuildings } from "./admin-building-list.js";
const $ = (id) => document.getElementById(id);
const PAGE = 50;
const state = { status: "pending", q: "", sort: "created", dir: "desc", rendering: "", view: "", offset: 0, total: 0, rows: [], open: null };
let firstLoad = true;
showSignOut();
let timer = 0;

const SORT_LABEL = {
  created: ["Newest first", "Oldest first"],
  decided: ["Newest first", "Oldest first"],
  size: ["Largest first", "Smallest first"],
};
const RENDER_WORDS = {
  requested: "Waiting for pictures",
  ready: "Ready to review",
  accepted: "Accepted",
  rejected: "Rejected",
  cancelled: "Cancelled",
};
const STATUS_WORDS = { pending: "Waiting", approved: "Approved", denied: "Denied" };
const VIEW_WORDS = { exterior: "Outside", interior: "Inside" };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");
const kb = (bytes) => `${Math.max(1, Math.round(bytes / 1024))} KB`;
const url = (path) => `${base}${path.replace(/^\//, "")}`;

function showError(message) {
  $("error").textContent = message;
  $("error").hidden = !message;
  if (message) window.scrollTo({ top: 0, behavior: "smooth" });
}

async function getJson(path, options) {
  const response = await fetch(url(path), { cache: "no-store", ...options });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) goToSignIn();
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

function syncControls() {
  for (const chip of document.querySelectorAll(".chip")) chip.setAttribute("aria-pressed", String(chip.dataset.status === state.status));
  $("sort-select").value = state.sort;
  if ($("view-filter")) $("view-filter").value = state.view;
  const words = SORT_LABEL[state.sort] || ["A to Z", "Z to A"];
  $("dir-btn").textContent = state.dir === "desc" ? words[0] : words[1];
  for (const th of document.querySelectorAll("th[aria-sort]")) {
    const key = th.querySelector("button").dataset.sort;
    th.setAttribute("aria-sort", key === state.sort ? (state.dir === "asc" ? "ascending" : "descending") : "none");
  }
}

function cell(label, content, className) {
  const td = el("td", className);
  td.dataset.label = label;
  if (content instanceof Node) td.append(content);
  else td.textContent = content ?? "";
  return td;
}

function pill(text, kind) {
  return el("span", `pill ${kind}`, text);
}

function buildingLabel(item) {
  return (item.building || "").trim() || "Building not given";
}

function renderRow(item) {
  const tr = el("tr", "row");
  tr.tabIndex = 0;
  tr.setAttribute("role", "button");
  tr.setAttribute("aria-label", `Open ${buildingLabel(item)}, ${STATUS_WORDS[item.status]}`);
  if (state.open === item.id) tr.classList.add("selected");
  const img = el("img");
  img.loading = "lazy";
  img.alt = "";
  img.src = url(item.imageUrl);
  const photo = cell("", img, "c-photo");
  const from = el("span", "", item.email);
  from.title = item.credit;
  tr.append(
    photo,
    cell("Building", buildingLabel(item), "c-building"),
    cell("Year", item.year || "—"),
    cell("Address", item.address || "—"),
    cell("Inside or outside", pill(VIEW_WORDS[item.view] || "Outside", item.view === "interior" ? "r-requested" : "approved")),
    cell("From", from),
    cell("Sent", when(item.createdAt)),
    cell("Status", pill(STATUS_WORDS[item.status], item.status)),
    cell("Size", kb(item.bytes)),
    cell("Rendering", item.renderingStatus ? pill(RENDER_WORDS[item.renderingStatus], `r-${item.renderingStatus}`) : "—"),
  );
  const open = () => openDetail(item);
  tr.addEventListener("click", open);
  tr.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open();
    }
  });
  return tr;
}

function render(data) {
  state.total = data.total;
  state.rows = data.rows;
  $("n-pending").textContent = data.tally.pending;
  $("n-approved").textContent = data.tally.approved;
  $("n-denied").textContent = data.tally.denied;
  $("n-all").textContent = data.tally.pending + data.tally.approved + data.tally.denied;
  $("rows").replaceChildren(...data.rows.map(renderRow));
  $("empty").hidden = data.rows.length > 0;
  $("table").hidden = data.rows.length === 0;
  const from = data.total ? data.offset + 1 : 0;
  $("range").textContent = data.total ? `Showing ${from}–${data.offset + data.rows.length} of ${data.total}` : "";
  $("prev").disabled = data.offset <= 0;
  $("next").disabled = data.offset + data.rows.length >= data.total;
  syncControls();
}

async function load() {
  const query = new URLSearchParams({
    status: state.status, q: state.q, sort: state.sort, dir: state.dir, rendering: state.rendering, view: state.view,
    limit: String(PAGE), offset: String(state.offset),
  });
  try {
    const data = await getJson(`admin/api/submissions?${query}`);
    if (firstLoad) {
      firstLoad = false;
      $("who").textContent = "Signed in as an administrator.";
      if (data.tally.pending === 0 && state.status === "pending") {
        state.status = "all";
        return load();
      }
    }
    render(data);
  } catch (error) {
    $("who").textContent = error.message;
    showError(error.message);
  }
}

function reload(resetPage = true) {
  if (resetPage) state.offset = 0;
  load();
}

// ---- Address, building and year (detail panel) ----
let buildings = [];
let buildingsPromise = null;
function ensureBuildings() {
  if (!buildingsPromise) {
    buildingsPromise = loadBuildings(base).then((list) => {
      buildings = list;
      return list;
    }).catch(() => {
      buildingsPromise = null;
      return [];
    });
  }
  return buildingsPromise;
}

function fillBuildingSelect(filter, selected, current) {
  const select = $("detail-building");
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  select.replaceChildren();
  select.add(new Option("I'm not sure which building", "unknown"));
  // A saved building that is not in the town list stays available.
  if (selected && selected !== "unknown" && !buildings.some((b) => b.id === selected)) {
    select.add(new Option(current?.building || selected, selected));
  }
  for (const b of buildings) {
    const text = b.search || b.label.toLowerCase();
    if (words.length && !words.every((w) => text.includes(w)) && b.id !== selected) continue;
    select.add(new Option(b.label, b.id));
  }
  select.value = selected || "unknown";
  if (select.selectedIndex < 0) select.value = "unknown";
}

function showDetailsMsg(message, good = false) {
  const msg = $("detail-details-msg");
  msg.textContent = message;
  msg.hidden = !message;
  msg.classList.toggle("good-text", good);
}

// ---- Detail panel ----
function fact(list, term, value) {
  if (value === undefined || value === null || value === "") return;
  list.append(el("dt", "", term), el("dd", "", value));
}

function openDetail(item) {
  state.open = item.id;
  $("detail-title").textContent = buildingLabel(item);
  $("detail-img").src = url(item.imageUrl);
  $("detail-img").alt = `Photo of ${buildingLabel(item)}`;
  $("detail-link").href = url(item.imageUrl);
  const facts = $("detail-facts");
  facts.replaceChildren();
  fact(facts, "Status", `${STATUS_WORDS[item.status]}${item.decidedBy ? ` by ${item.decidedBy}, ${when(item.decidedAt)}` : ""}`);
  fact(facts, "Year or era", item.year || "not given");
  fact(facts, "Street address", item.address || "not given");
  fact(facts, "Note from contributor", item.note || "none");
  fact(facts, "Credit if approved", item.credit);
  fact(facts, "From", `${item.email} (batch limit now ${item.batchLimit})`);
  fact(facts, "Sent", when(item.createdAt));
  fact(facts, "File", `${kb(item.bytes)} JPEG, ${item.gpsRemoved ? "location data removed" : "no location data found"}`);
  fact(facts, "Building id", item.buildingId);
  fact(facts, "Reviewer note", item.adminNote);
  if (item.renderingId) fact(facts, "Rendering", RENDER_WORDS[item.renderingStatus]);
  $("detail-address").value = item.address || "";
  $("detail-year").value = item.year || "";
  $("detail-building-search").value = "";
  fillBuildingSelect("", item.buildingId || "unknown", item);
  ensureBuildings().then(() => {
    if (state.open === item.id) fillBuildingSelect($("detail-building-search").value, $("detail-building").value, item);
  });
  showDetailsMsg("");
  const view = item.view === "interior" ? "interior" : "exterior";
  for (const input of document.querySelectorAll('#detail-view input[name="detail-view"]')) input.checked = input.value === view;
  $("detail-note").value = "";
  $("detail-error").hidden = true;
  const warning = $("detail-warning");
  warning.hidden = item.status === "pending";
  warning.textContent = item.status === "pending" ? "" : `This photo is already ${STATUS_WORDS[item.status].toLowerCase()}. Deciding again changes it. A batch size that was already worked out is not recalculated.`;
  $("act-approve").textContent = item.status === "approved" ? "Approve again" : "Approve";
  $("detail").hidden = false;
  $("scrim").hidden = false;
  document.body.classList.add("detail-open");
  $("detail").scrollTop = 0;
  $("detail-close").focus();
  for (const tr of document.querySelectorAll("#rows tr")) tr.classList.remove("selected");
  const index = state.rows.findIndex((row) => row.id === item.id);
  document.querySelectorAll("#rows tr")[index]?.classList.add("selected");
  $("detail").dataset.id = item.id;
}

function closeDetail() {
  state.open = null;
  $("detail").hidden = true;
  $("scrim").hidden = true;
  document.body.classList.remove("detail-open");
  for (const tr of document.querySelectorAll("#rows tr")) tr.classList.remove("selected");
}


async function saveView() {
  const id = state.open;
  if (!id) return;
  const picked = document.querySelector('#detail-view input[name="detail-view"]:checked');
  if (!picked) return failView("Choose inside or outside, then save.");
  $("act-view").disabled = true;
  try {
    const result = await getJson("admin/api/edit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, view: picked.value }),
    });
    await load();
    const item = state.rows.find((row) => row.id === id);
    if (item) openDetail(item);
  } catch (error) {
    failView(error.message);
  }
  $("act-view").disabled = false;
}

function failView(message) {
  $("detail-error").textContent = message;
  $("detail-error").hidden = !message;
}

$("detail-building-search").addEventListener("input", () => {
  const item = state.rows.find((row) => row.id === state.open);
  fillBuildingSelect($("detail-building-search").value, $("detail-building").value, item);
});

async function saveDetails() {
  const id = state.open;
  if (!id) return;
  const item = state.rows.find((row) => row.id === id);
  const buildingId = $("detail-building").value || "unknown";
  const body = { id, address: $("detail-address").value, building_id: buildingId, year: $("detail-year").value };
  const sameBuilding = buildingId === (item?.buildingId || "unknown");
  if (buildingId === "unknown") {
    // Leave a saved name alone when the building choice did not change.
    if (!sameBuilding) body.building_name = "";
  } else {
    const found = buildings.find((b) => b.id === buildingId);
    if (found) body.building_name = found.name;
    else if (item && item.buildingId === buildingId) body.building_name = item.building || "";
  }
  $("act-details").disabled = true;
  showDetailsMsg("");
  try {
    const result = await getJson("admin/api/edit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    await load();
    const fresh = state.rows.find((row) => row.id === id);
    const scroll = $("detail").scrollTop;
    if (fresh) openDetail(fresh);
    $("detail").scrollTop = scroll;
    const parts = ["Saved."];
    if (result.rendering?.status === "requested" && !item?.renderingId) parts.push("A rendering request was opened for this building.");
    else if (result.buildingNote) parts.push("The drawing request for this photo was moved to the new building, and a note was added to it.");
    showDetailsMsg(parts.join(" "), true);
  } catch (error) {
    showDetailsMsg(error.message);
  }
  $("act-details").disabled = false;
}

async function decide(action, needNote) {
  const id = $("detail").dataset.id;
  const note = $("detail-note").value.trim();
  const fail = (message) => {
    $("detail-error").textContent = message;
    $("detail-error").hidden = false;
    $("detail-note").focus();
  };
  if (needNote && !note) return fail(action === "deny" ? "Type a short reason first, then press Deny." : "Type the note first, then press Approve with note.");
  const buttons = [$("act-approve"), $("act-approve-note"), $("act-deny")];
  for (const b of buttons) b.disabled = true;
  try {
    const result = await getJson("admin/api/decide", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, action, note: action === "approve" && !needNote ? "" : note }),
    });
    closeDetail();
    const parts = [action === "approve" ? "Approved." : "Denied."];
    if (result.rendering?.status === "requested") parts.push("A rendering request was opened.");
    if (result.settled) parts.push(`Batch finished: ${result.settled.approved} approved, ${result.settled.denied} denied. That person's batch size went from ${result.settled.before} to ${result.settled.after}.`);
    showError("");
    $("error").textContent = parts.join(" ");
    $("error").hidden = false;
    $("error").classList.add("good");
    await load();
    refreshBadge();
  } catch (error) {
    fail(error.message);
  } finally {
    for (const b of buttons) b.disabled = false;
  }
}

async function refreshBadge() {
  try {
    const data = await getJson("admin/api/renderings?status=ready");
    const n = data.tally.ready;
    const badge = $("render-badge");
    badge.textContent = n ? String(n) : "";
    badge.className = n ? "count-badge" : "";
    badge.title = n ? `${n} to review` : "";
  } catch {
    // The badge is only a convenience.
  }
}

// ---- Wiring ----
for (const chip of document.querySelectorAll(".chip")) {
  chip.addEventListener("click", () => {
    state.status = chip.dataset.status;
    reload();
  });
}
$("search").addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    state.q = $("search").value.trim();
    reload();
  }, 250);
});
$("rendering-filter").addEventListener("change", () => {
  state.rendering = $("rendering-filter").value;
  reload();
});
$("view-filter").addEventListener("change", () => {
  state.view = $("view-filter").value;
  reload();
});
$("sort-select").addEventListener("change", () => {
  state.sort = $("sort-select").value;
  state.dir = ["created", "decided", "size"].includes(state.sort) ? "desc" : "asc";
  reload();
});
$("dir-btn").addEventListener("click", () => {
  state.dir = state.dir === "asc" ? "desc" : "asc";
  reload();
});
for (const button of document.querySelectorAll("th button[data-sort]")) {
  button.addEventListener("click", () => {
    const key = button.dataset.sort;
    if (state.sort === key) state.dir = state.dir === "asc" ? "desc" : "asc";
    else {
      state.sort = key;
      state.dir = ["created", "size"].includes(key) ? "desc" : "asc";
    }
    reload();
  });
}
$("refresh").addEventListener("click", () => {
  showError("");
  load();
  refreshBadge();
});
$("prev").addEventListener("click", () => {
  state.offset = Math.max(0, state.offset - PAGE);
  load();
});
$("next").addEventListener("click", () => {
  state.offset += PAGE;
  load();
});
$("detail-close").addEventListener("click", closeDetail);
$("scrim").addEventListener("click", closeDetail);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("detail").hidden) closeDetail();
});
$("act-view").addEventListener("click", () => saveView());
$("act-details").addEventListener("click", () => saveDetails());
$("act-approve").addEventListener("click", () => decide("approve", false));
$("act-approve-note").addEventListener("click", () => decide("approve", true));
$("act-deny").addEventListener("click", () => decide("deny", true));

syncControls();
load();
refreshBadge();
