const base = import.meta.env.BASE_URL;
import { goToSignIn, showSignOut } from "./admin-session.js";
import { filterAdvertisers, sortAdvertisers, hasFilters, norm } from "./advertiser-filter.js";
const $ = (id) => document.getElementById(id);
const state = { advertisers: [], schools: [], sort: "name", dir: "asc", filters: { town: "", county: "", school: "", text: "" } };
showSignOut();

const FIELDS = [
  "name", "signed_up_on", "business_name", "contact_name", "business_phone", "contact_phone",
  "business_address", "business_email", "contact_email", "notes", "rate", "town", "county",
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
const url = (path) => `${base}${path.replace(/^\//, "")}`;

function showMessage(message, good) {
  $("error").textContent = message;
  $("error").hidden = !message;
  $("error").classList.toggle("good", Boolean(good));
  if (message) window.scrollTo({ top: 0, behavior: "smooth" });
}

async function getJson(path, options) {
  const response = await fetch(url(path), { cache: "no-store", ...options });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) goToSignIn();
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

// "2026-03-05" -> "Mar 5, 2026" (no time zone shifting)
function niceDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || "");
  if (!m) return "";
  return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString([], { dateStyle: "medium" });
}

function cell(content, className = "") {
  const td = document.createElement("td");
  const box = el("div", `cell ${className}`.trim());
  if (content instanceof Node) box.append(content);
  else box.textContent = content || "";
  td.append(box);
  return td;
}

function drawReport() {
  const shown = sortAdvertisers(filterAdvertisers(state.advertisers, state.filters), state.sort, state.dir);
  const body = $("adv-rows");
  body.replaceChildren();
  for (const ad of shown) {
    const tr = el("tr", "adv");
    const logo = el("div", "logo-slot", "Logo coming");
    logo.title = "Logos will be added later";
    tr.append(cell(logo));
    const name = el("div");
    name.append(el("b", "", ad.name));
    if (/^EXAMPLE/i.test(ad.name)) {
      name.append(document.createElement("br"), el("span", "example-tag", "Example data, not real"));
    }
    tr.append(cell(name), cell(niceDate(ad.signed_up_on)), cell(ad.business_name), cell(ad.contact_name));
    tr.append(cell(ad.business_phone), cell(ad.contact_phone), cell(ad.business_address), cell(ad.business_email), cell(ad.contact_email));
    tr.append(cell(ad.notes), cell(ad.rate));
    tr.append(cell(ad.town), cell(ad.county));
    const tags = el("div");
    for (const s of ad.schools) tags.append(el("span", "school-tag", s.name));
    tr.append(cell(tags));
    const edit = el("button", "ghost", "Edit");
    edit.type = "button";
    edit.addEventListener("click", () => startEditAdvertiser(ad));
    tr.append(cell(edit, "mid"));
    body.append(tr);
  }
  const total = state.advertisers.length;
  $("empty").hidden = shown.length > 0;
  $("empty").textContent = total ? "No advertisers match." : "No advertisers yet. Add one below.";
  $("count").textContent = hasFilters(state.filters) ? `Showing ${shown.length} of ${total}` : `${total} advertiser${total === 1 ? "" : "s"}`;
  for (const th of document.querySelectorAll("#adv-table th[data-sort]")) {
    th.setAttribute("aria-sort", th.dataset.sort === state.sort ? (state.dir === "asc" ? "ascending" : "descending") : "none");
  }
}

function drawSchoolPick(selected = new Set()) {
  const find = norm($("a-school-find").value);
  const box = $("a-schools");
  const keep = selected.size ? selected : new Set([...box.querySelectorAll("input:checked")].map((i) => i.value));
  box.replaceChildren();
  $("a-schools-empty").hidden = state.schools.length > 0;
  for (const s of state.schools) {
    const label = `${s.name}${s.town ? `, ${s.town}` : ""}${s.county ? ` (${s.county})` : ""}`;
    if (find && !norm(label).includes(find) && !keep.has(s.id)) continue;
    const row = el("label");
    const box1 = document.createElement("input");
    box1.type = "checkbox";
    box1.value = s.id;
    box1.checked = keep.has(s.id);
    row.append(box1, document.createTextNode(label));
    box.append(row);
  }
}

function drawSchools() {
  const body = $("school-rows");
  body.replaceChildren();
  for (const s of state.schools) {
    const tr = document.createElement("tr");
    for (const text of [s.name, s.town, s.county, String(s.advertiser_count)]) {
      const td = document.createElement("td");
      td.textContent = text;
      tr.append(td);
    }
    const td = document.createElement("td");
    const edit = el("button", "ghost", "Edit");
    edit.type = "button";
    edit.addEventListener("click", () => startEditSchool(s));
    td.append(edit);
    tr.append(td);
    body.append(tr);
  }
}

function startEditAdvertiser(ad) {
  $("a-id").value = ad.id;
  for (const f of FIELDS) $(`a-${f}`).value = ad[f] || "";
  $("a-school-find").value = "";
  drawSchoolPick(new Set(ad.schools.map((s) => s.id)));
  $("adv-form-title").textContent = `Edit ${ad.name}`;
  $("a-cancel").hidden = false;
  $("adv-form-box").scrollIntoView({ behavior: "smooth", block: "start" });
}
function resetAdvertiserForm() {
  $("adv-form").reset();
  $("a-id").value = "";
  $("a-school-find").value = "";
  $("a-schools").replaceChildren();
  drawSchoolPick(new Set());
  $("adv-form-title").textContent = "Add an advertiser";
  $("a-cancel").hidden = true;
}
function startEditSchool(s) {
  $("s-id").value = s.id;
  $("s-name").value = s.name;
  $("s-town").value = s.town || "";
  $("s-county").value = s.county || "";
  $("school-add-title").textContent = `Edit ${s.name}`;
  $("s-cancel").hidden = false;
  $("school-form").scrollIntoView({ behavior: "smooth", block: "center" });
}
function resetSchoolForm() {
  $("school-form").reset();
  $("s-id").value = "";
  $("school-add-title").textContent = "Add a school";
  $("s-cancel").hidden = true;
}

async function load() {
  try {
    const data = await getJson("admin/api/advertisers");
    $("setup").hidden = data.ready;
    $("report-box").hidden = !data.ready;
    $("adv-form-box").hidden = !data.ready;
    $("school-box").hidden = !data.ready;
    state.advertisers = data.advertisers;
    state.schools = data.schools;
    drawReport();
    drawSchools();
    drawSchoolPick(new Set([...$("a-schools").querySelectorAll("input:checked")].map((i) => i.value)));
    $("who").textContent = "Signed in as an administrator.";
    showMessage("");
  } catch (error) {
    $("who").textContent = error.message;
    showMessage(error.message);
  }
}

$("adv-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const body = { id: $("a-id").value || undefined, school_ids: [...$("a-schools").querySelectorAll("input:checked")].map((i) => i.value) };
  for (const f of FIELDS) body[f] = $(`a-${f}`).value;
  $("a-save").disabled = true;
  try {
    await getJson("admin/api/advertisers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    resetAdvertiserForm();
    await load();
    showMessage("Saved.", true);
  } catch (error) {
    showMessage(error.message);
  } finally {
    $("a-save").disabled = false;
  }
});
$("a-cancel").addEventListener("click", resetAdvertiserForm);
$("a-school-find").addEventListener("input", () => drawSchoolPick());

$("school-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const body = { id: $("s-id").value || undefined, name: $("s-name").value, town: $("s-town").value, county: $("s-county").value };
  $("s-save").disabled = true;
  try {
    await getJson("admin/api/schools", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    resetSchoolForm();
    await load();
    showMessage("Saved.", true);
  } catch (error) {
    showMessage(error.message);
  } finally {
    $("s-save").disabled = false;
  }
});
$("s-cancel").addEventListener("click", resetSchoolForm);

for (const [id, key] of [["f-town", "town"], ["f-county", "county"], ["f-school", "school"], ["f-text", "text"]]) {
  $(id).addEventListener("input", () => {
    state.filters[key] = $(id).value;
    drawReport();
  });
}
$("clear").addEventListener("click", () => {
  for (const id of ["f-town", "f-county", "f-school", "f-text"]) $(id).value = "";
  state.filters = { town: "", county: "", school: "", text: "" };
  drawReport();
});
for (const th of document.querySelectorAll("#adv-table th[data-sort]")) {
  th.querySelector("button").addEventListener("click", () => {
    state.dir = state.sort === th.dataset.sort && state.dir === "asc" ? "desc" : "asc";
    state.sort = th.dataset.sort;
    drawReport();
  });
}

// Same red review count the other admin pages show beside "Renderings".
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

load();
refreshBadge();
