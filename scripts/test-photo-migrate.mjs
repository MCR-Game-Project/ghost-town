// The view column is added the same way as street_address: PRAGMA, then ALTER
// if missing, then fill empty values. Safe to run more than once.
import { migrate, photoView, requiredPhotoView } from "../server/lib.js";

let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(cond ? "PASS" : "FAIL", msg); };

function fakeDb(startCols, startRows) {
  const cols = new Set(startCols);
  const rows = startRows.map((row) => ({ ...row }));
  const sqls = [];
  const api = {
    prepare(sql) {
      const text = String(sql);
      sqls.push(text);
      return {
        bind(...args) { this._args = args; return this; },
        async all() {
          if (/PRAGMA table_info\(submissions\)/i.test(text)) {
            return { results: [...cols].map((name) => ({ name })) };
          }
          return { results: [] };
        },
        async run() {
          if (/ALTER TABLE submissions ADD COLUMN street_address/i.test(text)) cols.add("street_address");
          if (/ALTER TABLE submissions ADD COLUMN view/i.test(text)) {
            cols.add("view");
            for (const row of rows) if (row.view == null) row.view = "exterior";
          }
          if (/UPDATE submissions SET view = 'exterior' WHERE view IS NULL OR view = ''/i.test(text)) {
            for (const row of rows) if (!row.view) row.view = "exterior";
          }
          return {};
        },
      };
    },
  };
  return { api, cols, rows, sqls };
}

ok(photoView("Inside") === "interior" && photoView("OUTSIDE") === "exterior", "photoView accepts inside/outside wording");
ok(photoView("sideways") === "" && photoView("") === "", "unknown view is empty");
ok(requiredPhotoView("interior") === "interior", "requiredPhotoView accepts interior");
try { requiredPhotoView("sideways"); ok(false, "requiredPhotoView should reject a bad value"); }
catch (error) { ok(error.status === 400, "requiredPhotoView rejects a bad value with 400"); }

const first = fakeDb(["id", "year_text"], [{ id: "old", view: null }, { id: "blank", view: "" }]);
await migrate({ DB: first.api });
ok(first.cols.has("view") && first.cols.has("street_address"), "first run adds street_address and view when both are missing");
ok(first.rows.every((row) => row.view === "exterior"), "existing rows default to exterior");
ok(first.sqls.filter((s) => /ADD COLUMN view/i.test(s)).length === 1, "ALTER view runs once on the first migrate");

const second = fakeDb(["id", "street_address", "view"], [{ id: "kept", view: "interior" }, { id: "empty", view: "" }]);
await migrate({ DB: second.api });
ok(!second.sqls.some((s) => /ADD COLUMN view/i.test(s)) && !second.sqls.some((s) => /ADD COLUMN street_address/i.test(s)), "rerun does not ALTER columns that already exist");
ok(second.rows.find((r) => r.id === "kept").view === "interior", "an existing interior value is left alone");
ok(second.rows.find((r) => r.id === "empty").view === "exterior", "empty view values are filled with exterior on rerun");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
