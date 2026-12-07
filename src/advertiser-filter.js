// Filtering for the Advertisers report. Plain functions so they can be tested
// without a browser. Every search is a case-insensitive "contains" match and
// ignores accents and extra spaces. A blank search matches everything.
export function norm(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const has = (text, needle) => !needle || norm(text).includes(needle);

// advertiser: { name, contact, town, county, notes, schools: [{ id, name, town, county }] }
// filters: { town, county, school, schoolId, text }
//   town / county  match the advertiser's own town / county
//   school         matches the name of any school the advertiser is tied to
//   schoolId       exact school (from the pick list)
//   text           matches name, business name, contact name or notes
export function matchesAdvertiser(advertiser, filters = {}) {
  const town = norm(filters.town);
  const county = norm(filters.county);
  const school = norm(filters.school);
  const text = norm(filters.text);
  const schools = advertiser.schools || [];
  if (!has(advertiser.town, town)) return false;
  if (!has(advertiser.county, county)) return false;
  if (school && !schools.some((s) => norm(s.name).includes(school))) return false;
  if (filters.schoolId && !schools.some((s) => s.id === filters.schoolId)) return false;
  if (text && ![advertiser.name, advertiser.business_name, advertiser.contact_name, advertiser.notes].map(norm).join(" ").includes(text)) return false;
  return true;
}

export function filterAdvertisers(list, filters) {
  return list.filter((advertiser) => matchesAdvertiser(advertiser, filters));
}

const KEYS = { name: "name", signed_up_on: "signed_up_on", business_name: "business_name", contact_name: "contact_name", town: "town", county: "county" };
export function sortAdvertisers(list, key = "name", dir = "asc") {
  const field = KEYS[key] || "name";
  const sign = dir === "desc" ? -1 : 1;
  return [...list].sort((a, b) => {
    const left = norm(a[field]);
    const right = norm(b[field]);
    // Blank values go last either way.
    if (!left !== !right) return left ? -1 : 1;
    return sign * left.localeCompare(right) || norm(a.name).localeCompare(norm(b.name));
  });
}

export function hasFilters(filters = {}) {
  return Boolean(norm(filters.town) || norm(filters.county) || norm(filters.school) || norm(filters.text) || filters.schoolId);
}
