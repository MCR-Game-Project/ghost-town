// The year the walk opens at. The administrator sets "startYear" in the town's
// setup data (public/data/bushnell-years.json, next to "town" and "state").
//
// 1. A ?year= in the address wins when it is a four-digit year inside the data.
// 2. Otherwise the town's startYear, when it is a year inside the data.
// 3. Otherwise the earliest year in the data.
// It never returns 0 or any other year outside the data.

const FALLBACK_FIRST_YEAR = 1854; // used only if the data has no years at all

export function resolveStartYear(param, data) {
  const years = (Array.isArray(data?.years) ? data.years : [])
    .map((entry) => Number(entry?.year))
    .filter((year) => Number.isInteger(year) && year > 0);
  if (!years.length) return FALLBACK_FIRST_YEAR;
  const first = Math.min(...years);
  const last = Math.max(...years);
  const inRange = (year) => Number.isInteger(year) && year >= first && year <= last;
  if (typeof param === "string" && /^\d{4}$/.test(param.trim())) {
    const requested = Number(param.trim());
    if (inRange(requested)) return requested;
  }
  const configured = Number(data?.startYear);
  if (typeof data?.startYear !== "undefined" && data?.startYear !== null && inRange(configured)) return configured;
  return first;
}
