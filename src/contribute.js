import { loadBuildings } from "./building-list.js";
import { toUploadJpeg, TARGET_BYTES } from "./jpeg-resize.js";

const base = import.meta.env.BASE_URL;
const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const form = $("form");
const list = $("photos");
let buildings = [];
let place = { town: "Bushnell", state: "Illinois" };
let config = { maxBytes: TARGET_BYTES, startBatch: 10, termsVersion: "" };
let turnstileToken = "";
let converting = false;
let chosen = []; // { jpeg, row }

function showError(message) {
  $("error").textContent = message;
  $("error").hidden = !message;
  if (message) $("error").scrollIntoView({ behavior: "smooth", block: "center" });
}

function creditPreview() {
  const byName = form.credit.value === "name";
  $("name-field").hidden = !byName;
  // Choosing "Keep me anonymous" is the whole choice. There is no confirm
  // dialog or second checkbox. The name field is only for credit-by-name.
  if (!byName) $("credit-name").value = "";
  const name = $("credit-name").value.trim();
  $("credit-preview").textContent = byName ? `Photo donated by ${name || "…"}` : "Photo donated anonymously";
}

function fillSelect(select, filter, selected) {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  select.replaceChildren();
  const first = new Option("Choose the building…", "");
  select.add(first);
  select.add(new Option("I'm not sure which building (describe it in the note)", "unknown"));
  for (const b of buildings) {
    const text = b.search || b.label.toLowerCase();
    if (words.length && !words.every((w) => text.includes(w)) && b.id !== selected) continue;
    select.add(new Option(b.label, b.id));
  }
  select.value = selected || "";
}

function syncAddress(row) {
  const select = row.querySelector("select.building");
  const input = row.querySelector("input.address");
  const need = row.querySelector(".addr-need");
  if (!select || !input || !need) return;
  const known = select.value && select.value !== "unknown";
  const found = buildings.find((b) => b.id === select.value);
  need.textContent = known ? "(optional if we already know the building)" : "(needed unless you pick a known building)";
  input.setAttribute("aria-required", known ? "false" : "true");
  if (found?.address && (input.value === "" || input.dataset.prefilled === "1")) {
    input.value = found.address;
    input.dataset.prefilled = "1";
  } else if (!found?.address && input.dataset.prefilled === "1") {
    input.value = "";
    delete input.dataset.prefilled;
  }
}

function photoRow(file, index, defaults) {
  const li = document.createElement("li");
  li.className = "photo";
  const thumb = document.createElement("div");
  thumb.className = "thumb";
  thumb.textContent = "Preparing…";
  const fields = document.createElement("div");
  fields.className = "fields";
  const name = document.createElement("p");
  name.className = "fname";
  name.textContent = `${index + 1}. ${file.name} — shrinking to a 250 KB JPEG…`;
  const searchLabel = document.createElement("label");
  searchLabel.className = "field";
  searchLabel.textContent = "Building";
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Type to narrow the list, e.g. bank, church, Main";
  const select = document.createElement("select");
  select.className = "building";
  select.setAttribute("aria-label", "Building");
  fillSelect(select, "", defaults.building);
  search.addEventListener("input", () => {
    fillSelect(select, search.value, select.value);
    syncAddress(li);
  });
  searchLabel.append(search, select);
  const yearLabel = document.createElement("label");
  yearLabel.className = "field";
  yearLabel.textContent = "Year or era (if you know it)";
  const year = document.createElement("input");
  year.type = "text";
  year.maxLength = 40;
  year.className = "year";
  year.placeholder = "e.g. 1905, about 1910, 1920s";
  year.value = defaults.year || "";
  yearLabel.append(year);
  const yearHint = document.createElement("span");
  yearHint.className = "hint year-hint";
  yearHint.textContent = "For an inside photo, the year puts it in the scrapbook. If you do not know it, it will be kept under Year unknown.";
  yearLabel.append(yearHint);
  const viewField = document.createElement("fieldset");
  viewField.className = "choices photo-view";
  const viewLegend = document.createElement("legend");
  viewLegend.textContent = "Where was this photo taken?";
  const outside = document.createElement("label");
  const outsideIn = document.createElement("input");
  outsideIn.type = "radio";
  outsideIn.name = `view-${index}`;
  outsideIn.value = "exterior";
  outsideIn.className = "view-outside";
  outside.append(outsideIn, " Outside the building");
  const inside = document.createElement("label");
  const insideIn = document.createElement("input");
  insideIn.type = "radio";
  insideIn.name = `view-${index}`;
  insideIn.value = "interior";
  insideIn.className = "view-inside";
  inside.append(insideIn, " Inside the building");
  viewField.append(viewLegend, outside, inside);
  const addressLabel = document.createElement("label");
  addressLabel.className = "field";
  addressLabel.append("Street address");
  const addressNeed = document.createElement("span");
  addressNeed.className = "addr-need";
  addressLabel.append(" ", addressNeed);
  const address = document.createElement("input");
  address.type = "text";
  address.maxLength = 120;
  address.className = "address";
  address.autocomplete = "street-address";
  address.placeholder = "e.g. 123 E Main St";
  address.setAttribute("aria-label", "Street address");
  const addressHint = document.createElement("span");
  addressHint.className = "hint";
  addressHint.textContent = `Town: ${place.town}, ${place.state}. You only need the street address.`;
  addressLabel.append(address, addressHint);
  const noteLabel = document.createElement("label");
  noteLabel.className = "field";
  noteLabel.textContent = "Note or description";
  const note = document.createElement("textarea");
  note.maxLength = 1500;
  note.rows = 3;
  note.className = "note";
  note.placeholder = "Who took it, what it shows, where it came from…";
  noteLabel.append(note);
  fields.append(name, searchLabel, yearLabel, viewField, addressLabel, noteLabel);
  li.append(thumb, fields);
  select.addEventListener("change", () => {
    syncAddress(li);
    // Fill the same building into later photos that have none yet.
    const rows = [...list.children];
    for (const other of rows.slice(rows.indexOf(li) + 1)) {
      const s = other.querySelector("select.building");
      if (!s.value) {
        fillSelect(s, "", select.value);
        syncAddress(other);
      }
    }
  });
  address.addEventListener("input", () => { delete address.dataset.prefilled; });
  syncAddress(li);
  return li;
}

function setThumb(row, blob, label) {
  const thumb = row.querySelector(".thumb");
  thumb.replaceChildren();
  const img = document.createElement("img");
  img.alt = "";
  img.src = URL.createObjectURL(blob);
  thumb.append(img);
  row.querySelector(".fname").textContent = label;
}

async function onFiles() {
  showError("");
  const files = [...$("files").files];
  const defaults = {
    building: list.querySelector("select.building")?.value || params.get("building") || "",
    year: list.querySelector("input.year")?.value || params.get("year") || "",
  };
  if (defaults.building && !buildings.some((b) => b.id === defaults.building)) defaults.building = "";
  list.replaceChildren();
  chosen = [];
  const skipped = [];
  converting = true;
  $("send").disabled = true;
  for (const [i, file] of files.entries()) {
    const row = photoRow(file, i, defaults);
    list.append(row);
    try {
      const result = await toUploadJpeg(file);
      const kb = Math.max(1, Math.round(result.bytes / 1024));
      setThumb(row, result.blob, `${i + 1}. ${file.name} — ${kb} KB JPEG, ${result.width}×${result.height}`);
      chosen.push({ jpeg: result.blob, row });
    } catch (error) {
      row.querySelector(".thumb").textContent = "Could not use this photo";
      row.querySelector(".fname").textContent = `${i + 1}. ${file.name} — ${error.message}`;
      row.classList.add("failed");
      skipped.push(`${file.name}: ${error.message}`);
    }
  }
  converting = false;
  if (config.ready !== false) $("send").disabled = false;
  $("file-count").textContent = chosen.length
    ? `${chosen.length} photo${chosen.length === 1 ? "" : "s"} ready to send as JPEGs under 250 KB.${skipped.length ? ` ${skipped.join(" ")}` : ""}`
    : (skipped.join(" ") || "No photos could be prepared.");
}

function addProgress(text) {
  const li = document.createElement("li");
  li.textContent = text;
  $("progress").append(li);
  return li;
}

async function api(path, options) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

async function send(event) {
  event.preventDefault();
  showError("");
  if (converting) return showError("Please wait until the photos have been shrunk to JPEG.");
  if (!chosen.length) return showError("Please choose at least one photo.");
  for (const [i, item] of chosen.entries()) {
    const building = item.row.querySelector("select.building").value;
    if (!building) return showError(`Please choose the building for photo ${i + 1}.`);
    if (building === "unknown" && !item.row.querySelector("textarea.note").value.trim()) {
      return showError(`Photo ${i + 1}: please describe where the building was in the note.`);
    }
    const address = item.row.querySelector("input.address").value.trim();
    if (building === "unknown" && !address) {
      return showError(`Photo ${i + 1}: please enter the street address where the photo was taken, e.g. 123 E Main St.`);
    }
    if (!item.row.querySelector("input[type=radio][name^='view-']:checked")) {
      return showError(`Photo ${i + 1}: please choose whether the photo was taken inside or outside the building.`);
    }
  }
  if (form.credit.value === "name" && !$("credit-name").value.trim()) {
    return showError("Please enter your name as it should appear, or choose anonymous.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($("email").value.trim())) return showError("Please enter a working email address.");
  if (!$("agree").checked) return showError("Please check the box agreeing to the contributor terms.");
  if (config.turnstileSiteKey && !turnstileToken) return showError("Please finish the 'I am human' check.");

  const button = $("send");
  button.disabled = true;
  $("progress").hidden = false;
  $("progress").replaceChildren();
  try {
    const batch = await api(`${base}api/batch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: $("email").value.trim(),
        credit: form.credit.value,
        creditName: $("credit-name").value.trim(),
        agree: true,
        termsVersion: config.termsVersion,
        count: chosen.length,
        turnstileToken,
      }),
    });
    let sent = 0;
    for (const [i, item] of chosen.entries()) {
      const line = addProgress(`Photo ${i + 1}: sending…`);
      const select = item.row.querySelector("select.building");
      const body = new FormData();
      body.append("key", batch.key);
      body.append("building_id", select.value);
      body.append("building_name", select.selectedOptions[0]?.textContent || select.value);
      body.append("year", item.row.querySelector("input.year").value.trim());
      body.append("address", item.row.querySelector("input.address").value.trim());
      body.append("view", item.row.querySelector("input[type=radio][name^='view-']:checked")?.value || "");
      body.append("note", item.row.querySelector("textarea.note").value.trim());
      body.append("photo", item.jpeg, "photo.jpg");
      try {
        await api(`${base}api/batch/${batch.batchId}/photo`, { method: "POST", body });
        line.textContent = `Photo ${i + 1}: sent.`;
        sent += 1;
      } catch (error) {
        line.textContent = `Photo ${i + 1}: ${error.message}`;
      }
    }
    await api(`${base}api/batch/${batch.batchId}/finish`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: batch.key }),
    });
    const link = new URL(`${base}contribute.html?batch=${batch.batchId}&key=${batch.key}`, location.href).href;
    form.hidden = true;
    $("done").hidden = false;
    $("done-text").textContent = `${sent} photo${sent === 1 ? " was" : "s were"} sent for review. Nothing shows on the site until an administrator approves it.`;
    $("status-link").href = link;
    $("status-link").textContent = link;
    window.scrollTo(0, 0);
  } catch (error) {
    showError(error.message);
    button.disabled = false;
    window.turnstile?.reset();
    turnstileToken = "";
  }
}

async function showStatus(batchId, key) {
  form.hidden = true;
  $("status-view").hidden = false;
  const root = $("status-list");
  try {
    const data = await api(`${base}api/batch/${encodeURIComponent(batchId)}/status?key=${encodeURIComponent(key)}`);
    const words = { pending: "Waiting for review", approved: "Approved", denied: "Not used" };
    const ul = document.createElement("ul");
    for (const photo of data.photos) {
      const li = document.createElement("li");
      li.textContent = `${photo.building}${photo.address ? `, ${photo.address}` : ""}${photo.year ? `, ${photo.year}` : ""}: ${words[photo.status] || photo.status}${photo.note ? `. Note: ${photo.note}` : ""}`;
      ul.append(li);
    }
    const limit = document.createElement("p");
    limit.textContent = `Your batch limit right now: ${data.batchLimit} photos.`;
    root.replaceChildren(ul, limit);
  } catch (error) {
    root.textContent = error.message;
  }
}

function loadTurnstile(siteKey) {
  window.onTurnstileLoad = () => {
    window.turnstile.render("#turnstile", {
      sitekey: siteKey,
      callback: (token) => { turnstileToken = token; },
      "expired-callback": () => { turnstileToken = ""; },
    });
  };
  const script = document.createElement("script");
  script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad&render=explicit";
  script.async = true;
  document.head.append(script);
}

async function main() {
  if (params.get("batch") && params.get("key")) return showStatus(params.get("batch"), params.get("key"));
  form.addEventListener("submit", send);
  form.addEventListener("change", creditPreview);
  $("credit-name").addEventListener("input", creditPreview);
  creditPreview();
  $("files").addEventListener("change", onFiles);
  $("files").disabled = true;
  try {
    config = { ...config, ...(await api(`${base}api/config`)) };
  } catch {
    config.ready = false;
  }
  $("start-batch").textContent = config.startBatch;
  if (!config.ready) {
    $("not-ready").hidden = false;
    $("send").disabled = true;
  }
  if (config.turnstileSiteKey) loadTurnstile(config.turnstileSiteKey);
  buildings = await loadBuildings(base);
  try {
    const years = await (await fetch(`${base}data/bushnell-years.json`)).json();
    if (years.town && years.state) place = { town: years.town, state: years.state };
  } catch {
    // Keep the Bushnell, Illinois default if the town file does not load.
  }
  $("files").disabled = false;
}

main().catch((error) => showError(error.message));
