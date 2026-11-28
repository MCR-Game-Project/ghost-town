#!/usr/bin/env node
// Rendering queue for the agent that redraws buildings. Talks to the admin API
// with a Cloudflare Access service token. Nothing here deploys anything.
//
//   node scripts/rendering-queue.mjs list [--status requested|ready|accepted|rejected|cancelled|all]
//   node scripts/rendering-queue.mjs show <id> [--out DIR]       (saves the source photo to DIR/source.jpg)
//   node scripts/rendering-queue.mjs post <id> --before before.jpg --after after.jpg \
//        --summary "What changed" --branch BRANCH --commit SHA
//
// Settings (environment variables, never put them in the repo):
//   CF_ACCESS_CLIENT_ID      the service token's Client ID (ends in .access)
//   CF_ACCESS_CLIENT_SECRET  the service token's Client Secret
//   OURTOWN_URL              default https://ghost-town-cbu.pages.dev
// If the two token variables are unset, the script reads
// /workspace/secrets/ourtown-access-client-id.txt and
// /workspace/secrets/ourtown-access-client-secret.txt.
// Both pictures must be JPEGs of 250 KB or less. See docs/photo-upload-setup.md.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { queueSettings } from "./queue-settings.mjs";

const settings = queueSettings();
const base = settings.url;
const MAX = 250 * 1024;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function headers(extra = {}) {
  const id = settings.clientId;
  const secret = settings.clientSecret;
  const h = { ...extra };
  if (id && secret) {
    h["CF-Access-Client-Id"] = id;
    h["CF-Access-Client-Secret"] = secret;
  } else if (process.env.OURTOWN_DEV_SERVICE !== "1") {
    fail("Set CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET (the Access service token), or put them in /workspace/secrets/ourtown-access-client-id.txt and ourtown-access-client-secret.txt.");
  }
  if (process.env.OURTOWN_DEV_SERVICE === "1") h["x-dev-actor"] = "service"; // local wrangler test only
  return h;
}

async function call(path, options = {}) {
  const response = await fetch(`${base}${path}`, { redirect: "manual", ...options, headers: headers(options.headers) });
  if (response.status >= 300 && response.status < 400) {
    fail("Cloudflare Access sent us to a sign-in page. The service token is wrong, expired, or not allowed by the Access policy.");
  }
  return response;
}

async function json(path, options) {
  const response = await call(path, options);
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    fail(`Unexpected reply (${response.status}): ${text.slice(0, 200)}`);
  }
  if (!response.ok) fail(`${response.status}: ${data.error || text.slice(0, 200)}`);
  return data;
}

function args(list) {
  const out = { _: [] };
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].startsWith("--")) out[list[i].slice(2)] = list[++i];
    else out._.push(list[i]);
  }
  return out;
}

function describe(item) {
  const lines = [
    `${item.id}  [${item.status}, round ${item.round}]  ${item.building}${item.year ? `, ${item.year}` : ""}`,
    `  building id: ${item.buildingId}   credit: ${item.credit}`,
  ];
  if (item.photoNote) lines.push(`  contributor's note: ${item.photoNote}`);
  for (const n of item.notes) lines.push(`  round ${n.round} ${n.kind} (${n.by}): ${n.note || ""}`);
  return lines.join("\n");
}

async function jpegFile(path, label) {
  const bytes = await readFile(path).catch(() => fail(`Cannot read the ${label} file: ${path}`));
  if (bytes.length > MAX) fail(`The ${label} picture is ${Math.round(bytes.length / 1024)} KB. It must be 250 KB or less.`);
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) fail(`The ${label} picture must be a JPEG.`);
  return new Blob([bytes], { type: "image/jpeg" });
}

const [command, ...rest] = process.argv.slice(2);
const a = args(rest);

if (command === "list") {
  const status = a.status || "requested";
  const data = await json(`/admin/api/renderings?status=${encodeURIComponent(status)}`);
  console.log(`${data.items.length} ${status} (waiting ${data.tally.requested}, ready ${data.tally.ready}, accepted ${data.tally.accepted}, rejected ${data.tally.rejected})`);
  for (const item of data.items) console.log(describe(item));
} else if (command === "show") {
  const id = a._[0] || fail("Usage: show <id> [--out DIR]");
  const item = await json(`/admin/api/rendering/${encodeURIComponent(id)}`);
  console.log(describe(item));
  if (a.out) {
    await mkdir(a.out, { recursive: true });
    const photo = await call(item.sourceUrl);
    if (!photo.ok) fail(`Could not download the source photo (${photo.status}).`);
    const file = join(a.out, "source.jpg");
    await writeFile(file, Buffer.from(await photo.arrayBuffer()));
    console.log(`source photo saved to ${file}`);
  }
} else if (command === "post") {
  const id = a._[0];
  if (!id || !a.before || !a.after || !a.summary || !a.branch || !a.commit) {
    fail('Usage: post <id> --before before.jpg --after after.jpg --summary "..." --branch BRANCH --commit SHA');
  }
  const form = new FormData();
  form.append("before", await jpegFile(a.before, "before"), "before.jpg");
  form.append("after", await jpegFile(a.after, "after"), "after.jpg");
  form.append("summary", a.summary);
  form.append("branch", a.branch);
  form.append("commit", a.commit);
  const result = await json(`/admin/api/rendering/${encodeURIComponent(id)}/result`, { method: "POST", body: form });
  console.log(`posted: ${result.id} is now ${result.status} (round ${result.round}). Waiting for review. Nothing was deployed.`);
} else {
  fail("Commands: list | show <id> [--out DIR] | post <id> --before F --after F --summary S --branch B --commit SHA");
}
