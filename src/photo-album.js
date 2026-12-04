// Public inside-scrapbook and outside-photo flipper. Only approved photos
// from /api/building/:id are shown. Opening does not change the map year.
import "./photo-album.css";
import { scrapbookPages, sortPhotosNewestFirst, parsePhotoYear } from "./photo-year.js";

const base = import.meta.env.BASE_URL;
const $ = (id) => document.getElementById(id);
const cache = new Map();

let state = null;
let swipeX = null;

const url = (path) => `${base}${String(path || "").replace(/^\//, "")}`;

export async function loadBuildingPhotos(id) {
  if (!id) return { photos: [], interior: [], exterior: [] };
  if (cache.has(id)) return cache.get(id);
  const response = await fetch(url(`api/building/${encodeURIComponent(id)}`), { cache: "no-store" });
  const data = response.ok ? await response.json() : { photos: [] };
  const photos = data.photos || [];
  const packed = {
    photos,
    interior: data.interior || photos.filter((p) => p.view === "interior"),
    exterior: data.exterior || photos.filter((p) => p.view !== "interior"),
  };
  cache.set(id, packed);
  return packed;
}

export function forgetBuildingPhotos(id) {
  if (id) cache.delete(id);
  else cache.clear();
}

function pagesFor(kind, data) {
  if (kind === "interior") return scrapbookPages(data.interior || [], 2);
  return sortPhotosNewestFirst(data.exterior || []).map((photo) => ({
    yearLabel: parsePhotoYear(photo.year).label,
    photos: [photo],
  }));
}

function renderPage() {
  const book = $("pv-book");
  const empty = $("pv-empty");
  if (!state || !state.pages.length) {
    book.hidden = true;
    $("pv-nav").hidden = true;
    empty.hidden = false;
    empty.textContent = state?.kind === "interior"
      ? "There are no inside photos for this building yet."
      : "There are no outside photos for this building yet.";
    return;
  }
  empty.hidden = true;
  book.hidden = false;
  $("pv-nav").hidden = false;
  const page = state.pages[state.index];
  const spread = document.createElement("div");
  spread.className = `pv-spread${page.photos.length > 1 ? " two" : ""}`;
  for (const photo of page.photos) {
    const item = document.createElement("div");
    item.className = "pv-item";
    const figure = document.createElement("figure");
    const img = document.createElement("img");
    img.src = url(photo.url);
    img.alt = photo.note || `${page.yearLabel} photo`;
    const cap = document.createElement("figcaption");
    if (photo.note) cap.append(photo.note);
    if (photo.reviewerNote) {
      const prefix = cap.childNodes.length ? (/[.!?]$/.test(photo.note || "") ? " " : ". ") : "";
      cap.append(`${prefix}${photo.reviewerNote}`);
    }
    const credit = document.createElement("span");
    credit.className = "credit";
    credit.textContent = photo.credit || "";
    cap.append(credit);
    figure.append(img, cap);
    item.append(figure);
    spread.append(item);
  }
  const year = document.createElement("h3");
  year.className = "pv-year";
  year.textContent = page.yearLabel;
  book.replaceChildren(year, spread);
  const n = state.pages.length;
  $("pv-pos").textContent = n === 1
    ? page.yearLabel
    : (state.kind === "interior"
      ? `Page ${state.index + 1} of ${n} · ${page.yearLabel}`
      : `${state.index + 1} of ${n} · ${page.yearLabel}`);
  $("pv-prev").disabled = state.index <= 0;
  $("pv-next").disabled = state.index >= n - 1;
  $("pv-prev").textContent = "Newer";
  $("pv-next").textContent = state.kind === "interior" ? "Turn the page" : "Older";
}

function setKind(kind) {
  if (!state) return;
  state.kind = kind;
  state.pages = pagesFor(kind, state.data);
  state.index = 0;
  for (const button of document.querySelectorAll("#pv-tabs button")) {
    button.setAttribute("aria-current", String(button.dataset.kind === kind));
  }
  $("pv-title").textContent = kind === "interior" ? "Inside photos" : "Outside photos";
  renderPage();
}

export function closePhotoViewer() {
  const viewer = $("photo-viewer");
  if (!viewer || viewer.hidden) return;
  viewer.hidden = true;
  state = null;
}

export async function openBuildingPhotos(building, kind) {
  const viewer = $("photo-viewer");
  if (!viewer || !building?.id) return;
  viewer.hidden = false;
  $("pv-building").textContent = building.name || "This building";
  $("pv-empty").hidden = true;
  $("pv-book").hidden = true;
  $("pv-title").textContent = "Photos";
  try {
    const data = await loadBuildingPhotos(building.id);
    const start = kind || (data.interior.length ? "interior" : "exterior");
    const hasBoth = data.interior.length > 0 && data.exterior.length > 0;
    $("pv-tabs").hidden = !hasBoth;
    state = { building, data, kind: start, pages: [], index: 0 };
    setKind(start);
  } catch (error) {
    $("pv-empty").hidden = false;
    $("pv-empty").textContent = error.message || "The photos could not be opened.";
    $("pv-nav").hidden = true;
  }
  $("pv-close").focus();
}

function turn(delta) {
  if (!state || !state.pages.length) return;
  const next = state.index + delta;
  if (next < 0 || next >= state.pages.length) return;
  state.index = next;
  renderPage();
}

function onKey(event) {
  if (!$("photo-viewer") || $("photo-viewer").hidden) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closePhotoViewer();
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    turn(1);
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    turn(-1);
  }
}

export function bindPhotoViewer() {
  const viewer = $("photo-viewer");
  if (!viewer || viewer.dataset.bound) return;
  viewer.dataset.bound = "1";
  $("pv-close").addEventListener("click", closePhotoViewer);
  $("pv-prev").addEventListener("click", () => turn(-1));
  $("pv-next").addEventListener("click", () => turn(1));
  $("pv-tab-inside").addEventListener("click", () => setKind("interior"));
  $("pv-tab-outside").addEventListener("click", () => setKind("exterior"));
  viewer.addEventListener("click", (event) => {
    if (event.target === viewer) closePhotoViewer();
  });
  const book = $("pv-book");
  book.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    swipeX = event.clientX;
  });
  book.addEventListener("pointerup", (event) => {
    if (swipeX == null) return;
    const dx = event.clientX - swipeX;
    swipeX = null;
    if (dx > 50) turn(-1);
    else if (dx < -50) turn(1);
  });
  book.addEventListener("pointercancel", () => { swipeX = null; });
  window.addEventListener("keydown", onKey);
}

if (typeof window !== "undefined") {
  window.__openBuildingPhotos = openBuildingPhotos;
  window.__closePhotoViewer = closePhotoViewer;
}
