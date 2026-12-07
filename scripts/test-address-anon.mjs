// node scripts/test-address-anon.mjs   (npm run test:address-anon)
// Checks the contributor form and schema without a running server:
// one anonymous choice (no confirm dialog or second checkbox), and the
// street-address column plus its safe migration.
import { readFileSync } from "node:fs";

let fail = 0;
const check = (ok, msg) => {
  if (!ok) fail += 1;
  console.log(ok ? "PASS" : "FAIL", msg);
};

const html = readFileSync(new URL("../contribute.html", import.meta.url), "utf8");
const js = readFileSync(new URL("../src/contribute.js", import.meta.url), "utf8");
const lib = readFileSync(new URL("../server/lib.js", import.meta.url), "utf8");
const schema = readFileSync(new URL("../docs/photo-upload-schema.sql", import.meta.url), "utf8");
const photo = readFileSync(new URL("../functions/api/batch/[id]/photo.js", import.meta.url), "utf8");

const anonInputs = [...html.matchAll(/<input\b[^>]*>/gi)].filter((m) => /value="anonymous"|id="anon|name="anon/i.test(m[0]));
check(anonInputs.length === 1 && /type="radio"/.test(anonInputs[0][0]) && /value="anonymous"/.test(anonInputs[0][0]), "the form has exactly one anonymous control, and it is a radio button");
check(!/type="checkbox"[^>]*anonymous|anonymous[^>]*type="checkbox"/i.test(html), "there is no second anonymous checkbox");
check(!/\bconfirm\s*\(|\bprompt\s*\(/.test(js) && !/\bconfirm\s*\(/.test(html), "the form never opens a confirm or prompt dialog");
check(/form\.credit\.value === "anonymous"|form\.credit\.value === "name"/.test(js) && /Keep me anonymous/.test(html), "anonymous is a single credit choice on the form");
check(!/if\s*\(\s*form\.credit\.value === "anonymous"[\s\S]{0,200}confirm/.test(js), "choosing anonymous does not ask for a second confirmation");

check(/className = "address"/.test(js) && /Street address/.test(js), "each photo has a street address field");
check(!/building === "unknown" && !address/.test(js), "the form accepts a blank address even when the building is unknown");
check(/Town: \$\{place\.town\}, \$\{place\.state\}/.test(js), "the form shows the town and state from the town config, not as extra fields");

check(/street_address TEXT/.test(lib) && /street_address TEXT/.test(schema), "new databases include submissions.street_address");
check(/ALTER TABLE submissions ADD COLUMN street_address TEXT/.test(lib) && /ALTER TABLE submissions ADD COLUMN street_address TEXT/.test(schema), "the safe ALTER TABLE is documented and used by the server");
check(/PRAGMA table_info\(submissions\)/.test(lib) && /names\.has\("street_address"\)/.test(lib), "the server adds the column only when it is missing");
check(!/buildingId === "unknown" && !address/.test(photo), "the server accepts a blank address even when the building is unknown");

process.exit(fail ? 1 : 0);
