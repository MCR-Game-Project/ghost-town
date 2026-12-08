// Filtering, sorting and CSV export for the Photo Directory. Plain functions so
// they can be tested without a browser. Every search is a case-insensitive
// "contains" match that ignores accents and extra spaces; a blank search matches
// everything. (Admin-only code: the public contribute page does not use it.)
export function norm(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// "bushnell-il" -> "Bushnell, IL"; "st-louis-mo" -> "St Louis, MO"; anything else is title-cased.
export function townLabel(key) {
  const parts = String(key || "").trim().split("-").filter(Boolean);
  if (!parts.length) return "";
  const title = (word) => word.charAt(0).toUpperCase() + word.slice(1);
  if (parts.length > 1 && /^[a-z]{2}$/i.test(parts[parts.length - 1])) {
    const state = parts.pop().toUpperCase();
    return `${parts.map(title).join(" ")}, ${state}`;
  }
  return parts.map(title).join(" ");
}

// "2026-12-06T21:35:45.244Z" -> "2026-12-06" in the given time zone (default: the town's, Central).
export function dateOnly(iso, timeZone = "America/Chicago") {
  const t = Date.parse(iso || "");
  if (Number.isNaN(t)) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(t));
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// photo: { town, name, address, donor, email, ... }
// filters: { town, name, address, donor }   donor matches the donor's name OR email
export function matchesPhoto(photo, filters = {}) {
  const town = norm(filters.town);
  const name = norm(filters.name);
  const address = norm(filters.address);
  const donor = norm(filters.donor);
  if (town && !`${norm(townLabel(photo.town))} ${norm(photo.town)}`.includes(town)) return false;
  if (name && !norm(photo.name).includes(name)) return false;
  if (address && !norm(photo.address).includes(address)) return false;
  if (donor && !`${norm(photo.donor)} ${norm(photo.email)}`.includes(donor)) return false;
  return true;
}

export function filterPhotos(list, filters) {
  return list.filter((photo) => matchesPhoto(photo, filters));
}

export function hasFilters(filters = {}) {
  return Boolean(norm(filters.town) || norm(filters.name) || norm(filters.address) || norm(filters.donor));
}

const SORT_VALUE = {
  town: (p) => norm(townLabel(p.town)),
  name: (p) => norm(p.name),
  address: (p) => norm(p.address),
  donor: (p) => norm(p.donor || p.email),
  added: (p) => String(p.addedAt || ""),
  approved: (p) => String(p.approvedAt || ""),
};

// Blank values go last either way. Numbers sort as numbers (5 Elm before 100 Main). Ties fall back to newest first.
export function sortPhotos(list, key = "added", dir = "desc") {
  const value = SORT_VALUE[key] || SORT_VALUE.added;
  const sign = dir === "desc" ? -1 : 1;
  return [...list].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    if (!left !== !right) return left ? -1 : 1;
    const order = left.localeCompare(right, "en", { numeric: true });
    return sign * order || String(b.addedAt || "").localeCompare(String(a.addedAt || "")) || String(a.id).localeCompare(String(b.id));
  });
}

export const CSV_COLUMNS = ["Town", "Name", "Address", "Year", "Inside or outside", "Donor", "Donor email", "Date added", "Date approved", "Photo URL"];

// A cell that starts with = + - or @ could run as a formula when opened in a spreadsheet; a leading ' stops that.
export function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// origin: "https://admin.ustadt.com" (the photo links need an admin sign-in to open)
export function toCsv(list, origin = "") {
  const lines = [CSV_COLUMNS.map(csvCell).join(",")];
  for (const p of list) {
    lines.push([
      townLabel(p.town), p.name, p.address, p.year, p.view === "interior" ? "Inside" : "Outside", p.donor, p.email,
      dateOnly(p.addedAt), dateOnly(p.approvedAt), `${origin}${p.imageUrl}`,
    ].map(csvCell).join(","));
  }
  return `\ufeff${lines.join("\r\n")}\r\n`;
}
