const base = import.meta.env.BASE_URL;
import { goToSignIn, showSignOut } from "./admin-session.js";
import { filterPhotos, sortPhotos, hasFilters, toCsv, townLabel, dateOnly } from "./photo-directory-filter.js";
const $ = (id) => document.getElementById(id);
const state = { photos: [], sort: "added", dir: "desc", filters: { town: "", name: "", address: "", donor: "" }, shown: [] };
showSignOut();

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
const url = (path) => `${base}${path.replace(/^\//, "")}`;

function showMessage(message) {
  $("error").textContent = message;
  $("error").hidden = !message;
  if (message) window.scrollTo({ top: 0, behavior: "smooth" });
}

async function getJson(path) {
  const response = await fetch(url(path), { cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) goToSignIn();
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

function cell(label, content, className) {
  const td = el("td", className);
  td.dataset.label = label;
  if (content instanceof Node) td.append(content);
  else td.textContent = content || "";
  return td;
}

// "2026-12-06" -> "Dec 6, 2026"
function niceDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOnly(iso));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString([], { dateStyle: "medium" }) : "";
}

function label(photo) {
  return photo.name || photo.address || "Building not identified yet";
}

function openPhoto(photo) {
  $("pd-big").src = url(photo.imageUrl);
  $("pd-big").alt = label(photo);
  $("pd-caption").textContent = [label(photo), photo.address && photo.name ? photo.address : "", photo.year].filter(Boolean).join(" · ");
  $("pd-full").href = url(photo.imageUrl);
  $("pd-scrim").hidden = false;
  document.body.classList.add("detail-open");
  $("pd-close").focus();
}

function closePhoto() {
  $("pd-scrim").hidden = true;
  $("pd-big").removeAttribute("src");
  document.body.classList.remove("detail-open");
}

function draw() {
  const shown = sortPhotos(filterPhotos(state.photos, state.filters), state.sort, state.dir);
  state.shown = shown;
  const body = $("pd-rows");
  body.replaceChildren();
  for (const photo of shown) {
    const tr = el("tr", "pd-row");
    const button = el("button", "thumb");
    button.type = "button";
    button.title = "Click to see the photo larger";
    button.setAttribute("aria-label", `Show the photo of ${label(photo)} larger`);
    const img = el("img");
    img.loading = "lazy";
    img.alt = "";
    img.src = url(photo.imageUrl);
    button.append(img);
    button.addEventListener("click", () => openPhoto(photo));
    const name = photo.name ? el("b", "", photo.name) : el("i", "", "Building not identified yet");
    const donor = photo.donor ? photo.donor : el("i", "", "Anonymous");
    tr.append(
      cell("", button, "c-photo"),
      cell("Town", townLabel(photo.town)),
      cell("Name", name, "pd-name"),
      cell("Address", photo.address),
      cell("Year", photo.year),
      cell("Donor", donor),
      cell("Email", photo.email, "pd-email"),
      cell("Added", niceDate(photo.addedAt)),
      cell("Approved", niceDate(photo.approvedAt)),
    );
    body.append(tr);
  }
  const total = state.photos.length;
  $("pd-table").hidden = shown.length === 0;
  $("empty").hidden = shown.length > 0;
  $("empty").textContent = total ? "No photos match." : "No photos have been accepted and added to the walk yet.";
  $("count").textContent = hasFilters(state.filters)
    ? `Showing ${shown.length} of ${total} photo${total === 1 ? "" : "s"}`
    : `${total} photo${total === 1 ? "" : "s"}`;
  $("export").textContent = hasFilters(state.filters) ? `Export these ${shown.length} (CSV)` : "Export CSV";
  $("export").disabled = shown.length === 0;
  for (const th of document.querySelectorAll("#pd-table th[data-sort]")) {
    th.setAttribute("aria-sort", th.dataset.sort === state.sort ? (state.dir === "asc" ? "ascending" : "descending") : "none");
  }
}

async function load() {
  try {
    const data = await getJson("admin/api/photo-directory");
    $("who").textContent = "Signed in as an administrator.";
    state.photos = data.photos;
    showMessage("");
    draw();
  } catch (error) {
    $("who").textContent = error.message;
    showMessage(error.message);
  }
}

for (const [id, key] of [["f-town", "town"], ["f-name", "name"], ["f-address", "address"], ["f-donor", "donor"]]) {
  $(id).addEventListener("input", () => {
    state.filters[key] = $(id).value;
    draw();
  });
}
$("clear").addEventListener("click", () => {
  for (const id of ["f-town", "f-name", "f-address", "f-donor"]) $(id).value = "";
  state.filters = { town: "", name: "", address: "", donor: "" };
  draw();
});
for (const th of document.querySelectorAll("#pd-table th[data-sort]")) {
  th.querySelector("button").addEventListener("click", () => {
    const text = th.dataset.sort === "added" || th.dataset.sort === "approved";
    state.dir = state.sort === th.dataset.sort ? (state.dir === "asc" ? "desc" : "asc") : text ? "desc" : "asc";
    state.sort = th.dataset.sort;
    draw();
  });
}

$("export").addEventListener("click", () => {
  const csv = toCsv(state.shown, location.origin);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const link = el("a");
  link.href = URL.createObjectURL(blob);
  link.download = `photo-directory-${dateOnly(new Date().toISOString())}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

$("pd-close").addEventListener("click", closePhoto);
$("pd-scrim").addEventListener("click", (event) => {
  if (event.target === $("pd-scrim")) closePhoto();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("pd-scrim").hidden) closePhoto();
});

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
