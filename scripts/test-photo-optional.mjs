// node scripts/test-photo-optional.mjs   (npm run test:photo-optional)
// Descriptive photo fields are optional. A multi-photo batch is accepted
// first; a short follow-up then walks only the photos still missing details.
import { readFileSync } from "node:fs";

let fail = 0;
const check = (ok, msg) => {
  if (!ok) fail += 1;
  console.log(ok ? "PASS" : "FAIL", msg);
};

const js = readFileSync(new URL("../src/contribute.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../contribute.html", import.meta.url), "utf8");
const photo = readFileSync(new URL("../functions/api/batch/[id]/photo.js", import.meta.url), "utf8");
const update = readFileSync(new URL("../functions/api/batch/[id]/photo/[photoId].js", import.meta.url), "utf8");
const admin = readFileSync(new URL("../src/admin.js", import.meta.url), "utf8");
const batch = readFileSync(new URL("../functions/api/batch.js", import.meta.url), "utf8");

// ---- client: no descriptive field blocks the send ----
check(!/Please choose the building for photo/.test(js), "the form does not require a building before send");
check(!/please enter the street address where the photo was taken/.test(js), "the form does not require a street address before send");
check(!/please describe where the building was in the note/.test(js), "the form does not require a note when the building is unknown");
check(!/please choose whether the photo was taken inside or outside/.test(js), "the form does not require inside or outside before send");
check(/Street address, if you know it/.test(js), "the address field is labeled as optional and encouraged");
check(/This is the most helpful thing you can add/.test(js), "the address hint says it is the most helpful thing to add");
check(/select\.value \|\| "unknown"/.test(js), "a blank building is sent as unknown");
check(/buildingName: known \?/.test(js) && /: ""/.test(js), "a blank or unknown building is sent with an empty name");
check(/checked"\)\?\.value \|\| "exterior"/.test(js), "a blank view is sent as exterior");

// credit, email, terms, turnstile, and at least one photo stay required
check(/Please choose at least one photo/.test(js), "send still requires at least one prepared photo");
check(/Please enter your name as it should appear, or choose anonymous/.test(js), "send still requires a credit name when crediting by name");
check(/Please enter a working email address/.test(js), "send still requires a working email");
check(/Please check the box agreeing to the contributor terms/.test(js), "send still requires the contributor terms box");
check(/Please finish the 'I am human' check/.test(js), "send still requires the bot check when it is configured");
check(/body\.agree !== true/.test(batch) && /validEmail\(body\.email\)/.test(batch), "the batch API still requires terms agreement and a working email");
check(/Please enter your name as it should appear/.test(batch), "the batch API still requires a credit name when crediting by name");
check(/verifyTurnstile/.test(batch), "the batch API still runs the bot check");

// ---- accept every photo; one failure does not stop the rest ----
check(/for \(const \[i, item\] of chosen\.entries\(\)\)/.test(js) && /catch \(error\)/.test(js), "each photo is sent on its own, and a failure is caught");
check(/could not be sent/.test(js) && /failed\.push/.test(js) && /received\.push/.test(js), "a failed photo is reported and the received ones are kept");
check(/None of the photos arrived/.test(js), "the result says so when no photo arrived");

// ---- follow-up walkthrough ----
check(/id="follow-up"/.test(html) && /Save &amp; next/.test(html) && />Skip</.test(html), "the page has a follow-up step with Save & next and Skip");
check(/needsFollowUp/.test(js) && /!meta\.address/.test(js), "follow-up is only for photos still missing details, chiefly the address");
check(/startFollowUp\(missing/.test(js), "follow-up starts after the photos have been received");
check(/follow-skip/.test(js) && /nextFollow\(\)/.test(js), "Skip goes on to the next photo and leaves the blanks");
check(/api\/batch\/\$\{followCtx\.batchId\}\/photo\/\$\{item\.id\}/.test(js), "Save posts an update to the already-received submission");

// ---- server: upload accepts blanks ----
check(/if \(!buildingId\) buildingId = "unknown"/.test(photo), "the upload API stores a blank building as unknown");
check(!/Please choose which building the photo shows/.test(photo), "the upload API does not reject a blank building or name");
check(!/please describe where it was in the note/.test(photo), "the upload API does not require a note for an unknown building");
check(!/Please enter the street address where this photo was taken/.test(photo), "the upload API does not require a street address");
check(/rawView == null \|\| String\(rawView\)\.trim\(\) === "" \? "exterior"/.test(photo), "a missing view is stored as exterior");

// ---- contributor update endpoint ----
check(/batches WHERE id = \?/.test(update) && /key_hash/.test(update) && /sha256/.test(update), "the update API requires the contributor's batch key");
check(/status !== "pending"/.test(update) && /already been reviewed/.test(update), "the update API refuses a photo after an administrator has decided");
check(/batch_id = \?/.test(update), "the update API only touches a photo in that same batch");
check(/street_address = \?/.test(update) && /building_id = \?/.test(update) && /year_text = \?/.test(update), "the update API can set address, building, and year");
check(!/r2_key/.test(update) && !/status = 'approved'/.test(update), "the update API does not change the photo file or approve it");

// ---- admin list still works with a blank building name ----
check(/Building not given/.test(admin), "the admin list shows a stand-in when the building name is blank");

if (fail) {
  console.error(`${fail} check${fail === 1 ? "" : "s"} failed`);
  process.exit(1);
}
console.log("all checks passed");
