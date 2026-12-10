const base = import.meta.env.BASE_URL;
import { goToSignIn, showSignOut } from "./admin-session.js";
import { filterAdvertisers, sortAdvertisers, hasFilters } from "./advertiser-filter.js";
const $ = (id) => document.getElementById(id);
const state = { advertisers: [], sort: "name", dir: "asc", filters: { town: "", county: "", text: "" } };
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

function startEditAdvertiser(ad) {
  $("a-id").value = ad.id;
  for (const f of FIELDS) $(`a-${f}`).value = ad[f] || "";
  $("adv-form-title").textContent = `Edit ${ad.name}`;
  $("a-cancel").hidden = false;
  $("adv-form-box").scrollIntoView({ behavior: "smooth", block: "start" });
}
function resetAdvertiserForm() {
  $("adv-form").reset();
  $("a-id").value = "";
  $("adv-form-title").textContent = "Add an advertiser";
  $("a-cancel").hidden = true;
}

async function load() {
  try {
    const data = await getJson("admin/api/advertisers");
    $("setup").hidden = data.ready;
    $("report-box").hidden = !data.ready;
    $("adv-form-box").hidden = !data.ready;
    state.advertisers = data.advertisers;
    drawReport();
    $("who").textContent = "Signed in as an administrator.";
    showMessage("");
  } catch (error) {
    $("who").textContent = error.message;
    showMessage(error.message);
  }
}

$("adv-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  // No school_ids is sent: Our Town does not show schools, and the API leaves any
  // stored advertiser-to-school links exactly as they are when school_ids is absent.
  const body = { id: $("a-id").value || undefined };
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
for (const [id, key] of [["f-town", "town"], ["f-county", "county"], ["f-text", "text"]]) {
  $(id).addEventListener("input", () => {
    state.filters[key] = $(id).value;
    drawReport();
  });
}
$("clear").addEventListener("click", () => {
  for (const id of ["f-town", "f-county", "f-text"]) $(id).value = "";
  state.filters = { town: "", county: "", text: "" };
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
