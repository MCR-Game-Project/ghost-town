// Advertisers and the schools they are tied to. Used by /admin/api/advertisers.
// Our Town's Advertisers page no longer shows schools or calls /admin/api/schools
// (that route was removed), but the school tables and their data stay in D1.
// These tables come from migrations/0001_advertisers.sql,
// which is applied by hand; nothing here creates tables on its own.
import { HttpError, cleanText, randomId, now } from "./lib.js";

export function requireDb(env) {
  if (!env.DB) throw new HttpError(503, "The database is not set up yet.");
}

// True when the three tables exist.
export async function tablesReady(env) {
  const result = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('schools', 'advertisers', 'advertiser_schools')",
  ).all();
  return (result.results || []).length === 3;
}

const TEXT_FIELDS = [
  ["business_name", 120], ["contact_name", 120], ["business_phone", 40], ["contact_phone", 40],
  ["business_address", 200], ["business_email", 120], ["contact_email", 120],
  ["notes", 1000], ["town", 80], ["county", 80],
];

// A real calendar date as YYYY-MM-DD, or "" when blank.
export function cleanDate(value) {
  const text = cleanText(value, 10);
  if (!text) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const d = match && new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  if (!d || d.getUTCFullYear() !== +match[1] || d.getUTCMonth() !== +match[2] - 1 || d.getUTCDate() !== +match[3]) {
    throw new HttpError(400, "The sign-up date must be a real date, like 2026-12-07.");
  }
  return text;
}

export function cleanAdvertiser(body) {
  const name = cleanText(body?.name, 120);
  if (!name) throw new HttpError(400, "Please give the advertiser a name.");
  // school_ids is optional. When the request does not send a list (Our Town's page
  // no longer does), schoolIds stays null and saveAdvertiser leaves the stored
  // advertiser_schools links untouched. Only a sent array (even an empty one)
  // replaces the ties.
  const schoolIds = Array.isArray(body?.school_ids)
    ? [...new Set(body.school_ids.map((id) => cleanText(id, 64)).filter(Boolean))].slice(0, 200)
    : null;
  const out = { id: cleanText(body?.id, 64), name, signed_up_on: cleanDate(body?.signed_up_on), schoolIds };
  for (const [key, max] of TEXT_FIELDS) out[key] = cleanText(body?.[key], max);
  // Rate is a holding column: nothing decided, so it stays null unless text is given.
  out.rate = cleanText(body?.rate, 200) || null;
  return out;
}

export function cleanSchool(body) {
  const name = cleanText(body?.name, 120);
  if (!name) throw new HttpError(400, "Please give the school a name.");
  return {
    id: cleanText(body?.id, 64),
    name,
    town: cleanText(body?.town, 80),
    county: cleanText(body?.county, 80),
  };
}

export async function listSchools(env) {
  const result = await env.DB.prepare(
    `SELECT s.id, s.name, s.town, s.county,
            (SELECT COUNT(*) FROM advertiser_schools x WHERE x.school_id = s.id) AS advertiser_count
       FROM schools s ORDER BY s.name COLLATE NOCASE`,
  ).all();
  return result.results || [];
}

export async function listAdvertisers(env) {
  const [ads, links, schools] = await Promise.all([
    env.DB.prepare(`SELECT id, name, signed_up_on, business_name, contact_name, business_phone, contact_phone, business_address,
            business_email, contact_email, notes, rate, town, county
       FROM advertisers ORDER BY name COLLATE NOCASE`).all(),
    env.DB.prepare("SELECT advertiser_id, school_id FROM advertiser_schools").all(),
    env.DB.prepare("SELECT id, name, town, county FROM schools").all(),
  ]);
  const byId = new Map((schools.results || []).map((s) => [s.id, s]));
  const tied = new Map();
  for (const link of links.results || []) {
    const school = byId.get(link.school_id);
    if (!school) continue;
    if (!tied.has(link.advertiser_id)) tied.set(link.advertiser_id, []);
    tied.get(link.advertiser_id).push(school);
  }
  return (ads.results || []).map((ad) => ({
    ...ad,
    schools: (tied.get(ad.id) || []).sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

// Create (no id) or update (id) an advertiser. Its school ties are replaced only
// when a school list was sent (input.schoolIds is an array); otherwise they are
// left exactly as stored.
export async function saveAdvertiser(env, input) {
  const t = now();
  let id = input.id;
  if (id) {
    const found = await env.DB.prepare("SELECT id FROM advertisers WHERE id = ?").bind(id).first();
    if (!found) throw new HttpError(404, "That advertiser is no longer in the list.");
  } else {
    id = randomId();
  }
  // Only keep schools that exist. A null list means "not sent": leave ties alone.
  const replaceTies = Array.isArray(input.schoolIds);
  let schoolIds = [];
  if (replaceTies && input.schoolIds.length) {
    const marks = input.schoolIds.map(() => "?").join(",");
    const known = await env.DB.prepare(`SELECT id FROM schools WHERE id IN (${marks})`).bind(...input.schoolIds).all();
    const ok = new Set((known.results || []).map((r) => r.id));
    schoolIds = input.schoolIds.filter((sid) => ok.has(sid));
  }
  const cols = ["name", "signed_up_on", "business_name", "contact_name", "business_phone", "contact_phone",
    "business_address", "business_email", "contact_email", "notes", "rate", "town", "county"];
  const values = cols.map((c) => (c === "signed_up_on" ? input[c] || null : input[c]));
  const statements = [];
  if (input.id) {
    statements.push(
      env.DB.prepare(`UPDATE advertisers SET ${cols.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ?`)
        .bind(...values, t, id),
    );
  } else {
    statements.push(
      env.DB.prepare(`INSERT INTO advertisers (id, ${cols.join(", ")}, created_at, updated_at) VALUES (${"?, ".repeat(cols.length + 3).slice(0, -2)})`)
        .bind(id, ...values, t, t),
    );
  }
  if (replaceTies) {
    statements.push(env.DB.prepare("DELETE FROM advertiser_schools WHERE advertiser_id = ?").bind(id));
    for (const schoolId of schoolIds) {
      statements.push(env.DB.prepare("INSERT INTO advertiser_schools (advertiser_id, school_id) VALUES (?, ?)").bind(id, schoolId));
    }
  }
  await env.DB.batch(statements);
  return id;
}

export async function saveSchool(env, input) {
  const t = now();
  if (input.id) {
    const found = await env.DB.prepare("SELECT id FROM schools WHERE id = ?").bind(input.id).first();
    if (!found) throw new HttpError(404, "That school is no longer in the list.");
    await env.DB.prepare("UPDATE schools SET name = ?, town = ?, county = ?, updated_at = ? WHERE id = ?")
      .bind(input.name, input.town, input.county, t, input.id).run();
    return input.id;
  }
  const id = randomId();
  await env.DB.prepare("INSERT INTO schools (id, name, town, county, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, input.name, input.town, input.county, t, t).run();
  return id;
}
