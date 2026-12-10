// Advertisers: filter logic, input cleaning, and saving/listing against the real
// migration SQL (run in an in-memory SQLite, never the live database).
import { readFileSync, existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { matchesAdvertiser, filterAdvertisers, sortAdvertisers, hasFilters, norm } from "../src/advertiser-filter.js";
import { cleanAdvertiser, cleanSchool, cleanDate, tablesReady, saveAdvertiser, saveSchool, listAdvertisers, listSchools } from "../server/advertisers.js";

let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(cond ? "PASS" : "FAIL", msg); };

// ---- filter logic (all names below are made-up test values) ----
const s1 = { id: "s1", name: "Test Elementary", town: "Alpha", county: "North" };
const s2 = { id: "s2", name: "Test High School", town: "Beta", county: "South" };
const list = [
  { id: "a", name: "Ad One", business_name: "One Co", contact_name: "Pat", notes: "banner", town: "Alpha", county: "North", signed_up_on: "2026-03-01", schools: [s1] },
  { id: "b", name: "Ad Two", business_name: "Two Co", contact_name: "Sam", notes: "", town: "Beta", county: "South", signed_up_on: "2026-01-15", schools: [s1, s2] },
  { id: "c", name: "ad three", business_name: "", contact_name: "", notes: "", town: "Gamma ville", county: "North", signed_up_on: null, schools: [] },
];
const ids = (f) => filterAdvertisers(list, f).map((a) => a.id).join(",");
ok(norm("  Café   NORTH ") === "cafe north", "norm ignores case, accents and extra spaces");
ok(ids({}) === "a,b,c" && !hasFilters({}) && !hasFilters({ town: "  " }), "no filters shows everything");
ok(ids({ county: "north" }) === "a,c", "county search is case-insensitive");
ok(ids({ county: "nor" }) === "a,c", "county search matches part of a word");
ok(ids({ town: "ville" }) === "c", "town search matches part of a town");
ok(ids({ town: "alpha", county: "south" }) === "", "town and county filters combine (AND)");
ok(ids({ school: "high" }) === "b", "school search finds advertisers tied to that school");
ok(ids({ school: "test" }) === "a,b", "school search matches any tied school; untied advertisers are left out");
ok(ids({ schoolId: "s1" }) === "a,b" && ids({ schoolId: "s2" }) === "b" && ids({ schoolId: "zz" }) === "", "exact school id filter");
ok(ids({ text: "one co" }) === "a" && ids({ text: "sam" }) === "b" && ids({ text: "BANNER" }) === "a", "text search covers name, business, contact and notes");
ok(matchesAdvertiser({ name: "x" }, { school: "a" }) === false, "advertiser with no schools list does not crash");
ok(sortAdvertisers(list, "name").map((a) => a.id).join(",") === "a,c,b", "sort by name");
ok(sortAdvertisers(list, "signed_up_on", "asc").map((a) => a.id).join(",") === "b,a,c", "sort by date, blank dates last");
ok(sortAdvertisers(list, "signed_up_on", "desc").map((a) => a.id).join(",") === "a,b,c", "blank dates stay last when reversed");
ok(sortAdvertisers(list, "bogus").length === 3, "unknown sort key falls back to name");

// ---- input cleaning ----
ok(cleanDate("") === "" && cleanDate("2026-12-07") === "2026-12-07", "date accepts blank or a real date");
for (const bad of ["2026-02-30", "12/07/2026", "soon"]) {
  try { cleanDate(bad); ok(false, `date rejects ${bad}`); } catch (e) { ok(e.status === 400, `date rejects ${bad}`); }
}
try { cleanAdvertiser({ name: "  " }); ok(false, "blank name rejected"); } catch (e) { ok(e.status === 400, "advertiser needs a name"); }
try { cleanSchool({}); ok(false, "blank school rejected"); } catch (e) { ok(e.status === 400, "school needs a name"); }
const cleaned = cleanAdvertiser({ name: " Ad ", rate: "", school_ids: ["s1", "s1", " ", "s2"], notes: "x".repeat(2000) });
ok(cleaned.name === "Ad" && cleaned.rate === null && cleaned.signed_up_on === "", "name trimmed, rate stays empty (null), date blank");
ok(cleaned.schoolIds.join(",") === "s1,s2" && cleaned.notes.length === 1000, "school ids de-duplicated, notes capped");

// ---- the migration SQL, saving and listing, in memory ----
const sqlite = new DatabaseSync(":memory:");
const wrap = (sql) => {
  const q = { args: [], bind(...a) { q.args = a; return q; } };
  q.all = async () => ({ results: sqlite.prepare(sql).all(...q.args) });
  q.first = async () => sqlite.prepare(sql).get(...q.args) ?? null;
  q.run = async () => { sqlite.prepare(sql).run(...q.args); return {}; };
  q.exec = () => sqlite.prepare(sql).run(...q.args);
  return q;
};
const env = { DB: { prepare: wrap, async batch(list2) { sqlite.exec("BEGIN"); try { for (const s of list2) s.exec(); sqlite.exec("COMMIT"); } catch (e) { sqlite.exec("ROLLBACK"); throw e; } } } };
ok(!(await tablesReady(env)), "before the migration the tables are reported as not ready");
const migration = readFileSync(new URL("../migrations/0001_advertisers.sql", import.meta.url), "utf8");
ok(!/INSERT\s+INTO/i.test(migration), "migration inserts no rows (no advertisers or schools)");
sqlite.exec(migration);
sqlite.exec(migration);
ok(await tablesReady(env), "migration creates the three tables, and runs twice safely");
ok((await listAdvertisers(env)).length === 0 && (await listSchools(env)).length === 0, "tables start empty");

const idA = await saveSchool(env, cleanSchool({ name: "Test School A", town: "Alpha", county: "North" }));
const idB = await saveSchool(env, cleanSchool({ name: "Test School B" }));
const adId = await saveAdvertiser(env, cleanAdvertiser({ name: "Test Ad", signed_up_on: "2026-05-04", contact_name: "Pat", school_ids: [idA, idB, "missing"] }));
let ads = await listAdvertisers(env);
ok(ads.length === 1 && ads[0].schools.map((s) => s.name).join(",") === "Test School A,Test School B", "advertiser tied to two schools; unknown school id ignored");
ok(ads[0].rate === null && ads[0].signed_up_on === "2026-05-04", "rate stored as null; date kept");
await saveAdvertiser(env, cleanAdvertiser({ id: adId, name: "Test Ad 2", school_ids: [idB] }));
ads = await listAdvertisers(env);
ok(ads.length === 1 && ads[0].name === "Test Ad 2" && ads[0].schools.length === 1 && ads[0].signed_up_on === null, "edit replaces the school ties and keeps one row");
await saveAdvertiser(env, cleanAdvertiser({ name: "Other", school_ids: [idB] }));
const schools = await listSchools(env);
ok(schools.find((s) => s.id === idB).advertiser_count === 2 && schools.find((s) => s.id === idA).advertiser_count === 0, "school advertiser counts (many-to-many)");
await saveSchool(env, cleanSchool({ id: idA, name: "Test School A2", county: "East" }));
ok((await listSchools(env)).some((s) => s.name === "Test School A2" && s.county === "East"), "school edit");
try { await saveAdvertiser(env, cleanAdvertiser({ id: "nope", name: "x" })); ok(false, "edit of missing id"); } catch (e) { ok(e.status === 404, "editing a missing advertiser gives 404"); }

// ---- Our Town without schools: stored school links survive an edit that sends no school list ----
const linksOf = (advId) => sqlite.prepare("SELECT school_id FROM advertiser_schools WHERE advertiser_id = ? ORDER BY school_id").all(advId).map((r) => r.school_id).join(",");
const schoolsBefore = sqlite.prepare("SELECT * FROM schools ORDER BY id").all();
const tiesBefore = sqlite.prepare("SELECT * FROM advertiser_schools ORDER BY advertiser_id, school_id").all();
ok(cleanAdvertiser({ name: "No list" }).schoolIds === null, "no school_ids in the request means 'not sent' (null)");
ok(cleanAdvertiser({ name: "Null list", school_ids: null }).schoolIds === null, "school_ids: null also means 'not sent'");
ok(Array.isArray(cleanAdvertiser({ name: "Empty list", school_ids: [] }).schoolIds), "an explicit empty school_ids array is a real list");

// "Other" is tied to school B; edit it the way Our Town's page now saves (no school_ids).
const otherId = (await listAdvertisers(env)).find((a) => a.name === "Other").id;
ok(linksOf(otherId) === idB, "sample advertiser starts tied to one school");
await saveAdvertiser(env, cleanAdvertiser({ id: otherId, name: "Other edited", notes: "changed" }));
ads = await listAdvertisers(env);
ok(ads.find((a) => a.id === otherId).name === "Other edited", "edit without a school list still saves the advertiser's own fields");
ok(linksOf(otherId) === idB, "edit without a school list keeps the stored school link");

// The page's own save body, copied from src/advertisers.js, must not carry school_ids.
const pageSource = readFileSync(new URL("../src/advertisers.js", import.meta.url), "utf8");
ok(!/school_ids\s*:/.test(pageSource), "the Advertisers page never sends school_ids");

// The schools tables and all their rows are unchanged by edits that send no list.
ok(JSON.stringify(sqlite.prepare("SELECT * FROM schools ORDER BY id").all()) === JSON.stringify(schoolsBefore), "schools table rows unchanged");
ok(JSON.stringify(sqlite.prepare("SELECT * FROM advertiser_schools ORDER BY advertiser_id, school_id").all()) === JSON.stringify(tiesBefore), "advertiser_schools links unchanged");

// An explicit list still replaces the ties, as before (kept for Play the Fix, which uses schools).
await saveAdvertiser(env, cleanAdvertiser({ id: otherId, name: "Other edited", school_ids: [] }));
ok(linksOf(otherId) === "", "an explicit empty school list still clears the ties");

// ---- the Schools parts are gone from the Our Town page ----
const page = readFileSync(new URL("../admin/advertisers.html", import.meta.url), "utf8");
ok(!/f-school|k-schools|school-pick|a-schools|school-box|school-form/.test(page), "no School filter, Schools column, school picker or Schools section in the page");
ok(!/drawSchoolPick|drawSchools|school-form|f-school/.test(pageSource), "no school picker, Schools section or School filter code in the page script");
ok(!existsSync(new URL("../functions/admin/api/schools.js", import.meta.url)), "the unused /admin/api/schools route is removed");
for (const keep of ["f-town", "f-county", "f-text", "k-logo", "k-rate", "k-town", "k-county", "k-edit", "a-save"]) {
  ok(page.includes(`"${keep}"`) || page.includes(` ${keep}"`), `page keeps ${keep}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
