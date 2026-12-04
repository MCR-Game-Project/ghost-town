// Turn a contributor's year or era text into a sort key and a label for the
// scrapbook and the exterior flipper. Keep the wording they wrote, including
// "about", "circa", and decades such as "1920s". Photos with no year sort last.
export function parsePhotoYear(text) {
  const raw = String(text || "").trim();
  if (!raw) return { sort: null, label: "Year unknown" };
  const decade = raw.match(/\b((?:1[6-9]|20)\d0)s\b/i);
  if (decade) return { sort: Number(decade[1]), label: raw };
  const year = raw.match(/\b((?:1[6-9]|20)\d{2})\b/);
  if (year) return { sort: Number(year[1]), label: raw };
  return { sort: null, label: raw };
}

export function sortPhotosNewestFirst(photos) {
  return [...photos].sort((a, b) => {
    const ya = parsePhotoYear(a.year).sort;
    const yb = parsePhotoYear(b.year).sort;
    if (ya == null && yb == null) return String(a.id || "").localeCompare(String(b.id || ""));
    if (ya == null) return 1;
    if (yb == null) return -1;
    if (yb !== ya) return yb - ya;
    return String(a.id || "").localeCompare(String(b.id || ""));
  });
}

// Group a year's photos onto scrapbook pages. Up to two photos that share a
// year sit on one page; more of the same year get consecutive pages.
export function scrapbookPages(photos, perPage = 2) {
  const ordered = sortPhotosNewestFirst(photos);
  const groups = [];
  for (const photo of ordered) {
    const info = parsePhotoYear(photo.year);
    const key = info.sort == null ? `unknown\0${info.label}` : `${info.sort}\0${info.label}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.photos.push(photo);
    else groups.push({ key, label: info.sort == null ? "Year unknown" : info.label, photos: [photo] });
  }
  const pages = [];
  for (const group of groups) {
    for (let i = 0; i < group.photos.length; i += perPage) {
      pages.push({ yearLabel: group.label, photos: group.photos.slice(i, i + perPage) });
    }
  }
  return pages;
}
