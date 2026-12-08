// Photo Directory: filtering, sorting, CSV export, and the approved-only read-only
// query (run in an in-memory SQLite with made-up rows, never the live database).
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { matchesPhoto, filterPhotos, sortPhotos, hasFilters, toCsv, csvCell, townLabel, dateOnly, norm, CSV_COLUMNS } from "../src/photo-directory-filter.js";
import { listApprovedPhotos } from "../server/photo-directory.js";
import { onRequestGet } from "../functions/admin/api/photo-directory.js";
import { onRequest as adminGuard } from "../functions/admin/api/_middleware.js";

let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(cond ? "PASS" : "FAIL", msg); };

// ---- helpers ----
ok(norm("  Café   NORTH ") === "cafe north", "norm ignores case, accents and extra spaces");
ok(townLabel("bushnell-il") === "Bushnell, IL" && townLabel("st-louis-mo") === "St Louis, MO" && townLabel("") === "" && townLabel("springfield") === "Springfield", "town key shown as a readable town");
ok(dateOnly("2026-12-06T21:35:45.244Z") === "2026-12-06", "date added is a plain date");
ok(dateOnly("2026-12-07T01:05:17.486Z") === "2026-12-06", "a late-evening upload shows the Central-time date");
ok(dateOnly("") === "" && dateOnly("nonsense") === "", "blank or bad dates show nothing");

// ---- filters (all values below are made-up test data) ----
const list = [
  { id: "a", town: "alpha-il", name: "Test Bank", address: "100 Main St", year: "1910", donor: "Pat Example", email: "pat@example.test", addedAt: "2026-03-01T12:00:00Z", approvedAt: "2026-03-02T12:00:00Z", imageUrl: "/admin/api/image/a", view: "exterior" },
  { id: "b", town: "beta-mo", name: "Test Hotel", address: "5 Elm Ave", year: "", donor: "", email: "sam@example.test", addedAt: "2026-01-15T12:00:00Z", approvedAt: "2026-01-16T12:00:00Z", imageUrl: "/admin/api/image/b", view: "interior" },
  { id: "c", town: "alpha-il", name: "", address: "", year: "1920", donor: "Zed, \"The\" Donor", email: "zed@example.test", addedAt: "2026-02-10T12:00:00Z", approvedAt: "", imageUrl: "/admin/api/image/c", view: "exterior" },
];
const ids = (f) => filterPhotos(list, f).map((p) => p.id).join(",");
ok(ids({}) === "a,b,c" && !hasFilters({}) && !hasFilters({ town: "  " }), "no filters shows everything");
ok(ids({ town: "alpha" }) === "a,c" && ids({ town: "ALPHA, il" }) === "a,c" && ids({ town: "mo" }) === "b", "town filter: case-insensitive, matches the readable town");
ok(ids({ name: "bank" }) === "a" && ids({ name: "test" }) === "a,b", "name filter matches part of a building name");
ok(ids({ address: "elm" }) === "b" && ids({ address: "main" }) === "a", "address filter");
ok(ids({ donor: "pat" }) === "a" && ids({ donor: "SAM@EXAMPLE" }) === "b", "donor filter matches the donor's name or email");
ok(ids({ town: "alpha", name: "bank" }) === "a" && ids({ town: "alpha", name: "hotel" }) === "", "filters combine (AND)");
ok(matchesPhoto({}, { name: "x" }) === false && matchesPhoto({}, {}) === true, "a photo with missing fields does not crash");

// ---- sorting ----
const order = (k, d) => sortPhotos(list, k, d).map((p) => p.id).join(",");
ok(order("town", "asc") === "a,c,b" && order("town", "desc") === "b,a,c", "sort by town groups the same town together (ties newest first)");
ok(order("name", "asc") === "a,b,c" && order("name", "desc") === "b,a,c", "sort by name; photos with no name always last");
ok(order("address", "asc") === "b,a,c" && order("address", "desc") === "a,b,c", "sort by address (5 Elm before 100 Main, numbers sort as numbers); blank last");
ok(order("donor", "asc") === "a,b,c", "donor sort: Pat, then the anonymous donor's email (sam), then Zed");
ok(order("added", "desc") === "a,c,b" && order("added", "asc") === "b,c,a", "sort by date added");
ok(order("approved", "asc") === "b,a,c", "sort by approved date; blank last");
ok(order("bogus", "desc") === "a,c,b", "unknown sort key falls back to date added");
ok(list.map((p) => p.id).join(",") === "a,b,c", "sorting does not change the original list");

// ---- CSV ----
const csv = toCsv(sortPhotos(filterPhotos(list, { town: "alpha" }), "name", "asc"), "https://admin.example.test");
const lines = csv.replace(/^\ufeff/, "").trim().split("\r\n");
ok(csv.startsWith("\ufeff") && lines[0] === CSV_COLUMNS.join(","), "CSV starts with a byte-order mark and the column names");
ok(CSV_COLUMNS.join("|") === "Town|Name|Address|Year|Inside or outside|Donor|Donor email|Date added|Date approved|Photo URL", "CSV has town, name, address, year, view, donor, email, dates and photo URL");
ok(lines.length === 3, "CSV has only the filtered rows (2 of 3) plus the header");
ok(lines[1].startsWith("\"Alpha, IL\",Test Bank,100 Main St,1910,Outside,Pat Example,pat@example.test,2026-03-01,2026-03-02,https://admin.example.test/admin/api/image/a"), "CSV row has every field and the photo link");
ok(lines[2].includes("\"Zed, \"\"The\"\" Donor\"") && lines[2].includes(",zed@example.test,"), "commas and quotes are escaped");
ok(csvCell("=HYPERLINK(\"x\")").startsWith("\"'=") && csvCell("+1") === "'+1" && csvCell("@x") === "'@x" && csvCell("plain") === "plain", "text that could run as a spreadsheet formula is defused");
ok(toCsv([]).trim() === `\ufeff${CSV_COLUMNS.join(",")}`.trim(), "empty export is just the header");

// ---- the query: approved photos whose drawing is accepted, with donor and email, no writes ----
const sqlite = new DatabaseSync(":memory:");
sqlite.exec(`CREATE TABLE batches (id TEXT PRIMARY KEY, email TEXT NOT NULL, credit_name TEXT);
 CREATE TABLE submissions (id TEXT PRIMARY KEY, batch_id TEXT NOT NULL, town TEXT NOT NULL, building_id TEXT NOT NULL, building_name TEXT NOT NULL,
   year_text TEXT, street_address TEXT, view TEXT DEFAULT 'exterior', status TEXT NOT NULL DEFAULT 'pending', decided_at TEXT, created_at TEXT NOT NULL);
 INSERT INTO batches VALUES ('b1','donor1@example.test','Pat Example'), ('b2','donor2@example.test',NULL);
 CREATE TABLE renderings (id TEXT PRIMARY KEY, submission_id TEXT NOT NULL, status TEXT NOT NULL);
 INSERT INTO submissions VALUES
  ('s1','b1','bushnell-il','bank-1','First Bank','1900','1 Main','exterior','approved','2026-03-02T00:00:00Z','2026-03-01T00:00:00Z'),
  ('s2','b2','bushnell-il','unknown','','1920',NULL,'interior','approved','2026-03-03T00:00:00Z','2026-03-02T00:00:00Z'),
  ('s3','b1','bushnell-il','bank-1','First Bank',NULL,NULL,'exterior','pending',NULL,'2026-03-04T00:00:00Z'),
  ('s4','b1','bushnell-il','bank-1','First Bank',NULL,NULL,'exterior','denied','2026-03-05T00:00:00Z','2026-03-05T00:00:00Z'),
  ('s5','b1','bushnell-il','hotel-1','Grand Hotel',NULL,NULL,'exterior','approved','2026-03-06T00:00:00Z','2026-03-06T00:00:00Z'),
  ('s6','b1','bushnell-il','depot-1','Depot',NULL,NULL,'exterior','approved','2026-03-07T00:00:00Z','2026-03-07T00:00:00Z'),
  ('s7','b1','bushnell-il','mill-1','Mill',NULL,NULL,'exterior','approved','2026-03-08T00:00:00Z','2026-03-08T00:00:00Z'),
  ('s8','b1','bushnell-il','barn-1','Barn',NULL,NULL,'exterior','approved','2026-03-09T00:00:00Z','2026-03-09T00:00:00Z');
 INSERT INTO renderings VALUES
  ('r1','s1','accepted'),
  ('r5','s5','ready'),
  ('r6','s6','requested'),
  ('r7','s7','rejected'),
  ('r3','s3','accepted'),
  ('r8a','s8','accepted'), ('r8b','s8','accepted');
 `);
const seen = [];
const wrap = (sql) => {
  seen.push(sql);
  const q = { args: [], bind(...a) { q.args = a; return q; } };
  q.all = async () => ({ results: sqlite.prepare(sql).all(...q.args) });
  q.first = async () => sqlite.prepare(sql).get(...q.args) ?? null;
  q.run = async () => ({});
  return q;
};
const env = { DB: { prepare: wrap, async batch() { return []; } } };
const rows = await listApprovedPhotos(env);
ok(!rows.some((r) => r.id === "s2"), "an inside photo with no accepted drawing is left out");
ok(rows.map((r) => r.id).join(",") === "s8,s1", "only approved photos whose drawing is accepted are listed (ready, requested, rejected, no drawing, pending and denied are left out)");
ok(rows.filter((r) => r.id === "s8").length === 1, "a photo with two accepted drawings is listed once");
ok(!rows.some((r) => ["s3", "s4"].includes(r.id)), "a pending or denied photo is left out even if its drawing is accepted");
ok(rows[1].name === "First Bank" && rows[1].donor === "Pat Example" && rows[1].email === "donor1@example.test" && rows[1].address === "1 Main", "name, donor, donor email and address come through");
ok(rows[1].addedAt === "2026-03-01T00:00:00Z" && rows[1].approvedAt === "2026-03-02T00:00:00Z" && rows[1].imageUrl === "/admin/api/image/s1", "date added, date approved and the photo link");
ok(seen.every((sql) => /^\s*SELECT/i.test(sql)), "the directory only reads (every statement is a SELECT)");

// ---- the endpoint needs a signed-in person ----
const asService = await onRequestGet({ env, data: { admin: { kind: "service", id: "x" } } });
ok(asService.status === 403, "a service token is refused");
const asNobody = await onRequestGet({ env, data: {} });
ok(asNobody.status === 403 || asNobody.status === 401 || asNobody.status === 500, "no admin identity is refused");
const asPerson = await onRequestGet({ env, data: { admin: { kind: "person", email: "a@example.test" } } });
const body = await asPerson.json();
ok(asPerson.status === 200 && body.total === 2 && body.photos.length === 2, "a signed-in person gets the two photos with accepted drawings");

// Signed out (password sign-in is set up, no cookie): the guard in front of every /admin/api/* call answers 401.
const guarded = await adminGuard({
  request: new Request("https://admin.example.test/admin/api/photo-directory"),
  env: { ADMIN_USER: "a@example.test", ADMIN_PASSWORD_HASH: "x", ADMIN_SESSION_SECRET: "0123456789abcdef0123" },
  data: {},
  next: async () => new Response("reached the data"),
});
ok(guarded.status === 401, "signed out: the Photo Directory data is refused with 401");

// ---- wiring: the middleware guards it, the nav links to it, the build includes it ----
const middleware = readFileSync(new URL("../functions/admin/api/_middleware.js", import.meta.url), "utf8");
ok(/adminIdentity/.test(middleware), "all /admin/api/* calls (including this one) go through the admin sign-in check");
for (const page of ["index.html", "renderings.html", "advertisers.html", "photos.html"]) {
  ok(readFileSync(new URL(`../admin/${page}`, import.meta.url), "utf8").includes('href="photos.html"'), `${page} links to Photo Directory`);
}
ok(readFileSync(new URL("../vite.config.js", import.meta.url), "utf8").includes("admin/photos.html"), "photos page is part of the build");
ok(!/photo-directory/.test(readFileSync(new URL("../src/contribute.js", import.meta.url), "utf8")), "the public contribute page does not use the directory code");
const imports = readFileSync(new URL("../src/photo-directory-filter.js", import.meta.url), "utf8").match(/^import .*$/gm);
ok(!imports, "the filter module imports nothing (so it cannot join a chunk the public pages share)");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
