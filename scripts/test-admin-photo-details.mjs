// node scripts/test-admin-photo-details.mjs
// Admin Submissions detail panel: edit Address, Building and Year on a photo,
// before or after approval, and the rendering rules that go with a building change.
// Runs the real admin edit endpoint against an in-memory SQLite database.
// All rows are made-up EXAMPLE values. Never touches the live database.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { onRequestPost as edit } from "../functions/admin/api/edit.js";

let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(cond ? "PASS" : "FAIL", msg); };

const sqlite = new DatabaseSync(":memory:");
const wrap = (sql) => {
  const q = { args: [], bind(...a) { q.args = a; return q; } };
  q.all = async () => ({ results: sqlite.prepare(sql).all(...q.args) });
  q.first = async () => sqlite.prepare(sql).get(...q.args) ?? null;
  q.run = async () => { const r = sqlite.prepare(sql).run(...q.args); return { meta: { changes: Number(r.changes) } }; };
  return q;
};
const env = {
  DB: {
    prepare: wrap,
    async batch(list) {
      sqlite.exec("BEGIN");
      try { const out = []; for (const s of list) out.push(await s.run()); sqlite.exec("COMMIT"); return out; }
      catch (e) { sqlite.exec("ROLLBACK"); throw e; }
    },
  },
};
const person = { admin: { kind: "person", email: "example-admin@example.invalid" } };

async function post(body, data = person) {
  const request = new Request("http://localhost/admin/api/edit", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const response = await edit({ request, env, data });
  return { status: response.status, data: await response.json() };
}
const sub = (id) => sqlite.prepare("SELECT * FROM submissions WHERE id = ?").get(id);
const rend = (sid) => sqlite.prepare("SELECT * FROM renderings WHERE submission_id = ?").get(sid) ?? null;
const notes = (rid) => sqlite.prepare("SELECT kind, note, round FROM rendering_notes WHERE rendering_id = ? ORDER BY at, rowid").all(rid);

function reset() {
  sqlite.exec("DELETE FROM rendering_notes; DELETE FROM renderings; DELETE FROM submissions;");
  const ins = sqlite.prepare(
    `INSERT INTO submissions (id, batch_id, town, building_id, building_name, year_text, street_address, view, r2_key, mime, bytes, status, created_at)
     VALUES (?, 'ex-batch', 'bushnell-il', ?, ?, ?, ?, ?, 'k', 'image/jpeg', 1000, ?, '2026-12-01T00:00:00Z')`,
  );
  // id, building_id, building_name, year, address, view, status
  ins.run("approved-unknown", "unknown", "", null, null, "exterior", "approved");
  ins.run("pending-unknown", "unknown", "", null, null, "exterior", "pending");
  ins.run("approved-inside-unknown", "unknown", "", null, null, "interior", "approved");
  ins.run("approved-bank-ready", "example-bank", "EXAMPLE Bank", "1905", "100 Example St", "exterior", "approved");
  ins.run("approved-bank-requested", "example-bank", "EXAMPLE Bank", null, null, "exterior", "approved");
  ins.run("approved-bank-accepted", "example-bank", "EXAMPLE Bank", null, null, "exterior", "approved");
  ins.run("approved-unknown-cancelled", "unknown", "", null, null, "exterior", "approved");
  ins.run("denied-unknown", "unknown", "", null, null, "exterior", "denied");
  const r = sqlite.prepare(
    "INSERT INTO renderings (id, submission_id, town, building_id, status, round, created_at, updated_at) VALUES (?, ?, 'bushnell-il', ?, ?, 1, 'x', 'x')",
  );
  r.run("r-ready", "approved-bank-ready", "example-bank", "ready");
  r.run("r-requested", "approved-bank-requested", "example-bank", "requested");
  r.run("r-accepted", "approved-bank-accepted", "example-bank", "accepted");
  r.run("r-cancelled", "approved-unknown-cancelled", "unknown", "cancelled");
}
sqlite.exec(`CREATE TABLE submissions (
  id TEXT PRIMARY KEY, batch_id TEXT NOT NULL, town TEXT NOT NULL, building_id TEXT NOT NULL, building_name TEXT NOT NULL,
  year_text TEXT, note TEXT, street_address TEXT, view TEXT NOT NULL DEFAULT 'exterior', r2_key TEXT NOT NULL, mime TEXT NOT NULL,
  bytes INTEGER NOT NULL, gps_removed INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending', admin_note TEXT,
  decided_by TEXT, decided_at TEXT, created_at TEXT NOT NULL)`);
sqlite.exec(`CREATE TABLE renderings (
  id TEXT PRIMARY KEY, submission_id TEXT NOT NULL UNIQUE, town TEXT NOT NULL, building_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested', round INTEGER NOT NULL DEFAULT 1, summary TEXT, branch TEXT, commit_sha TEXT,
  before_key TEXT, after_key TEXT, before_bytes INTEGER, after_bytes INTEGER, posted_by TEXT, posted_at TEXT,
  decided_by TEXT, decided_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
sqlite.exec(`CREATE TABLE rendering_notes (
  id TEXT PRIMARY KEY, rendering_id TEXT NOT NULL, round INTEGER NOT NULL, kind TEXT NOT NULL, note TEXT, by TEXT NOT NULL, at TEXT NOT NULL)`);

// ---- saving the details ----
reset();
let res = await post({ id: "pending-unknown", address: "  201 W Main  ", year: "about 1910" });
ok(res.status === 200 && res.data.ok, "pending photo: address and year saved");
ok(sub("pending-unknown").street_address === "201 W Main" && sub("pending-unknown").year_text === "about 1910", "address trimmed; year kept as written");
ok(sub("pending-unknown").building_id === "unknown" && sub("pending-unknown").view === "exterior", "fields not sent are left alone (building, inside/outside)");
ok(rend("pending-unknown") === null, "pending photo: no rendering request opened");

reset();
res = await post({ id: "approved-bank-ready", address: "", year: "" });
ok(res.status === 200 && sub("approved-bank-ready").street_address === null && sub("approved-bank-ready").year_text === null, "after approval: address and year can be cleared");
ok(rend("approved-bank-ready").building_id === "example-bank" && notes("r-ready").length === 0, "clearing address/year leaves the rendering alone");

reset();
res = await post({ id: "approved-unknown", address: "x".repeat(300), year: "y".repeat(100), building_id: "example-hotel", building_name: "z".repeat(300) });
ok(sub("approved-unknown").street_address.length === 120, "address capped at 120 characters, like the upload page");
ok(sub("approved-unknown").year_text.length === 40, "year capped at 40 characters, like the upload page");
ok(sub("approved-unknown").building_name.length === 160, "building name capped at 160 characters, like the upload page");

reset();
res = await post({ id: "approved-unknown", building_id: "Not A Valid Id!" });
ok(res.status === 400 && /choose a building/.test(res.data.error), "a building id that is not a list-style id is refused");
ok(sub("approved-unknown").building_id === "unknown", "refused building leaves the photo unchanged");

reset();
res = await post({ id: "nope", address: "1 Main" });
ok(res.status === 404, "missing photo gives 404");
res = await post({ id: "approved-unknown" });
ok(res.status === 400, "a request with nothing to change is refused (same message as before)");
res = await post({ id: "approved-unknown", address: "1 Main" }, { admin: { kind: "service", id: "svc" } });
ok(res.status === 403, "a service token cannot edit photo details");

// ---- building "unknown" -> real building opens a rendering request ----
reset();
res = await post({ id: "approved-unknown", building_id: "example-hotel", building_name: "EXAMPLE Hotel" });
let r = rend("approved-unknown");
ok(res.status === 200 && r && r.status === "requested" && r.round === 1, "approved, outside, unknown -> real building: rendering request opened, round 1");
ok(r && r.building_id === "example-hotel", "the new request is for the new building");
ok(r && notes(r.id).length === 1 && notes(r.id)[0].kind === "requested", "a 'requested' row is added to the rendering notes");
ok(res.data.rendering?.status === "requested", "the reply says a rendering request was opened");

reset();
res = await post({ id: "pending-unknown", building_id: "example-hotel", building_name: "EXAMPLE Hotel" });
ok(sub("pending-unknown").building_id === "example-hotel" && rend("pending-unknown") === null, "pending photo: building saved, no rendering until it is approved");

reset();
res = await post({ id: "approved-inside-unknown", building_id: "example-hotel" });
ok(rend("approved-inside-unknown") === null, "approved inside photo: no rendering request");

reset();
res = await post({ id: "denied-unknown", building_id: "example-hotel" });
ok(sub("denied-unknown").building_id === "example-hotel" && rend("denied-unknown") === null, "denied photo: building saved, no rendering request");

reset();
res = await post({ id: "approved-unknown-cancelled", building_id: "example-hotel", building_name: "EXAMPLE Hotel" });
r = rend("approved-unknown-cancelled");
ok(r.status === "requested" && r.building_id === "example-hotel", "cancelled request is reopened for the new building");
ok(notes("r-cancelled").some((n) => n.kind === "requested"), "reopening adds a 'requested' note");

// ---- building changes while a rendering is open ----
reset();
res = await post({ id: "approved-bank-ready", building_id: "example-hotel", building_name: "EXAMPLE Hotel" });
r = rend("approved-bank-ready");
ok(sub("approved-bank-ready").building_id === "example-hotel", "ready rendering: photo building changed");
ok(r.building_id === "example-hotel" && r.status === "ready", "ready rendering: moved to the new building, status unchanged");
ok(notes("r-ready").length === 1 && notes("r-ready")[0].kind === "building-changed" && /EXAMPLE Bank.*EXAMPLE Hotel/.test(notes("r-ready")[0].note), "ready rendering: a note says the building changed");

reset();
res = await post({ id: "approved-bank-requested", building_id: "unknown" });
r = rend("approved-bank-requested");
ok(r.building_id === "unknown" && notes("r-requested")[0]?.kind === "building-changed", "requested rendering: changing back to 'not sure' is noted too");

reset();
res = await post({ id: "approved-bank-accepted", building_id: "example-hotel", building_name: "EXAMPLE Hotel" });
r = rend("approved-bank-accepted");
ok(sub("approved-bank-accepted").building_id === "example-hotel", "accepted rendering: photo building changed");
ok(r.building_id === "example-bank" && r.status === "accepted" && notes("r-accepted").length === 0, "accepted rendering: left as it was (pictures show the old building)");

reset();
res = await post({ id: "approved-bank-ready", building_id: "example-bank", building_name: "EXAMPLE Bank", address: "5 Example Ave" });
ok(notes("r-ready").length === 0 && rend("approved-bank-ready").building_id === "example-bank", "same building saved again: no building-changed note");

// ---- old inside/outside behavior is unchanged ----
reset();
res = await post({ id: "approved-bank-ready", view: "interior" });
ok(rend("approved-bank-ready").status === "cancelled" && notes("r-ready")[0].note === "Marked as an inside photo.", "inside change still cancels an open rendering");

reset();
sqlite.prepare("UPDATE submissions SET view = 'interior' WHERE id = 'approved-bank-ready'").run();
sqlite.prepare("UPDATE renderings SET status = 'cancelled' WHERE id = 'r-ready'").run();
res = await post({ id: "approved-bank-ready", view: "exterior" });
ok(rend("approved-bank-ready").status === "requested" && notes("r-ready").length === 0, "outside change still reopens a cancelled rendering, no extra note");

reset();
sqlite.prepare("UPDATE submissions SET view = 'interior' WHERE id = 'approved-unknown'").run();
res = await post({ id: "approved-unknown", view: "exterior" });
ok(rend("approved-unknown") === null, "outside change on an unknown building still opens nothing");

reset();
sqlite.prepare("UPDATE submissions SET building_id = 'example-bank' WHERE id = 'approved-unknown'").run();
res = await post({ id: "approved-unknown", view: "exterior" });
r = rend("approved-unknown");
ok(r && r.status === "requested" && notes(r.id)[0].note === "Marked as an outside photo.", "outside change on a known building still opens a request");

// ---- the page ----
const html = readFileSync(new URL("../admin/index.html", import.meta.url), "utf8");
const js = readFileSync(new URL("../src/admin.js", import.meta.url), "utf8");
ok(/id="detail-details"/.test(html) && /id="detail-address"/.test(html) && /id="detail-building"/.test(html) && /id="detail-year"/.test(html), "detail panel has Address, Building and Year fields");
ok(/I'm not sure which building/.test(js), "building list offers \"I'm not sure which building\"");
ok(/loadBuildings/.test(js), "building list is the same one the upload page uses");
ok(/id="detail-note"/.test(html), "the reviewer Note box is still there");
ok(html.indexOf('id="detail-details"') < html.indexOf('id="detail-view"'), "the new fields sit above Inside or outside");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

// The admin copy of the building list must match the public one (minus its first comment line).
{
  const { readFileSync } = await import("node:fs");
  const pub = readFileSync(new URL("../src/building-list.js", import.meta.url), "utf8");
  const adm = readFileSync(new URL("../src/admin-building-list.js", import.meta.url), "utf8").split("\n").slice(1).join("\n");
  if (pub !== adm) { console.error("FAIL: src/admin-building-list.js is out of sync with src/building-list.js"); process.exit(1); }
  console.log("ok - admin building list matches public building list");
}
