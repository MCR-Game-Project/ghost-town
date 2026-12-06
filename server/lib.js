import { stripGps } from "../src/exif-strip.js";
import { sessionIdentity, passwordLoginConfigured } from "./admin-session.js";

// Shared code for the photo upload Pages Functions.
// Bindings expected (see docs/photo-upload-setup.md):
//   DB      D1 database (contributors, batches, submissions)
//   PHOTOS_KV  Workers KV namespace (default, no payment method, 1 GB free)
//   PHOTOS     optional R2 bucket if more space is needed later
//   TURNSTILE_SITEKEY, TURNSTILE_SECRET   Cloudflare Turnstile keys
//   ACCESS_TEAM_DOMAIN, ACCESS_AUD, ADMIN_EMAILS   Cloudflare Access check for /admin
//   ADMIN_USER, ADMIN_PASSWORD_HASH, ADMIN_SESSION_SECRET   password sign-in at admin.ustadt.com (see server/admin-session.js)
//   SERVICE_TOKEN_IDS   Access service-token Client IDs allowed to use the rendering queue API
//   TOWN    town key, e.g. "bushnell-il" (optional, defaults to bushnell-il)

export const START_BATCH = 10;
export const TARGET_BYTES = 250 * 1024;
export const MAX_ACCEPT_BYTES = 260 * 1024;
export const MAX_BYTES = TARGET_BYTES;
export const TERMS_VERSION = "draft-1";
export const BATCH_UPLOAD_HOURS = 2;
export const DENIED_KEEP_DAYS = 30;
export const RENDERING_STATES = ["requested", "ready", "accepted", "rejected", "cancelled"];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS contributors (
     email TEXT PRIMARY KEY,
     batch_size INTEGER NOT NULL DEFAULT 10,
     created_at TEXT NOT NULL,
     batches_reviewed INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE TABLE IF NOT EXISTS batches (
     id TEXT PRIMARY KEY,
     town TEXT NOT NULL,
     email TEXT NOT NULL,
     credit_name TEXT,
     allowed INTEGER NOT NULL,
     planned INTEGER NOT NULL,
     uploaded INTEGER NOT NULL DEFAULT 0,
     key_hash TEXT NOT NULL,
     terms_version TEXT NOT NULL,
     terms_accepted_at TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'open',
     created_at TEXT NOT NULL,
     decided_at TEXT,
     outcome TEXT
   )`,
  `CREATE INDEX IF NOT EXISTS batches_email ON batches (email)`,
  `CREATE TABLE IF NOT EXISTS submissions (
     id TEXT PRIMARY KEY,
     batch_id TEXT NOT NULL,
     town TEXT NOT NULL,
     building_id TEXT NOT NULL,
     building_name TEXT NOT NULL,
     year_text TEXT,
     note TEXT,
     street_address TEXT,
     view TEXT NOT NULL DEFAULT 'exterior',
     r2_key TEXT NOT NULL,
     mime TEXT NOT NULL,
     bytes INTEGER NOT NULL,
     gps_removed INTEGER NOT NULL DEFAULT 0,
     status TEXT NOT NULL DEFAULT 'pending',
     admin_note TEXT,
     decided_by TEXT,
     decided_at TEXT,
     created_at TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS submissions_building ON submissions (town, building_id, status)`,
  `CREATE INDEX IF NOT EXISTS submissions_status ON submissions (status, created_at)`,
  `CREATE INDEX IF NOT EXISTS submissions_batch ON submissions (batch_id)`,
  `CREATE TABLE IF NOT EXISTS renderings (
     id TEXT PRIMARY KEY,
     submission_id TEXT NOT NULL,
     town TEXT NOT NULL,
     building_id TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'requested',
     round INTEGER NOT NULL DEFAULT 1,
     summary TEXT,
     branch TEXT,
     commit_sha TEXT,
     before_key TEXT,
     after_key TEXT,
     before_bytes INTEGER,
     after_bytes INTEGER,
     posted_by TEXT,
     posted_at TEXT,
     decided_by TEXT,
     decided_at TEXT,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS renderings_submission ON renderings (submission_id)`,
  `CREATE INDEX IF NOT EXISTS renderings_status ON renderings (status, updated_at)`,
  `CREATE TABLE IF NOT EXISTS rendering_notes (
     id TEXT PRIMARY KEY,
     rendering_id TEXT NOT NULL,
     round INTEGER NOT NULL,
     kind TEXT NOT NULL,
     note TEXT,
     by TEXT NOT NULL,
     at TEXT NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS rendering_notes_rendering ON rendering_notes (rendering_id, at)`,
];

// Photo storage: Workers KV by default; R2 if KV is not bound.
export function photoStore(env) {
  if (env.PHOTOS_KV) {
    return {
      put: (key, bytes) => env.PHOTOS_KV.put(key, bytes),
      get: (key) => env.PHOTOS_KV.get(key, "stream"),
      delete: (key) => env.PHOTOS_KV.delete(key),
    };
  }
  if (env.PHOTOS) {
    return {
      put: (key, bytes, mime) => env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: mime } }),
      get: async (key) => (await env.PHOTOS.get(key))?.body || null,
      delete: (key) => env.PHOTOS.delete(key),
    };
  }
  return null;
}

let schemaReady = null;

// Live D1 already has a submissions table. CREATE TABLE IF NOT EXISTS will not
// add a column, so we add missing columns when they are absent. Safe to run
// more than once. The same statements are in docs/photo-upload-schema.sql.
export async function migrate(env) {
  const info = await env.DB.prepare("PRAGMA table_info(submissions)").all();
  const names = new Set((info.results || []).map((col) => col.name));
  if (!names.has("street_address")) {
    await env.DB.prepare("ALTER TABLE submissions ADD COLUMN street_address TEXT").run();
  }
  if (!names.has("view")) {
    await env.DB.prepare("ALTER TABLE submissions ADD COLUMN view TEXT DEFAULT 'exterior'").run();
  }
  await env.DB.prepare("UPDATE submissions SET view = 'exterior' WHERE view IS NULL OR view = ''").run();
}

export function streetAddressOf(row) {
  return (row && row.street_address) || "";
}

// 'interior' or 'exterior'. Anything else, including a missing value on an
// older row, is treated as an exterior photo.
export function photoView(value) {
  const text = String(value || "").trim().toLowerCase();
  if (text === "interior" || text === "inside") return "interior";
  if (text === "exterior" || text === "outside") return "exterior";
  return "";
}

export function requiredPhotoView(value) {
  const view = photoView(value);
  if (view) return view;
  throw new HttpError(400, "Please say whether this photo was taken inside or outside the building.");
}

export function ensureSchema(env) {
  if (!env.DB) throw new HttpError(503, "Photo uploads are not set up yet (no database).");
  if (!schemaReady) {
    schemaReady = env.DB.batch(SCHEMA.map((sql) => env.DB.prepare(sql)))
      .then(() => migrate(env))
      .catch((error) => {
        schemaReady = null;
        throw error;
      });
  }
  return schemaReady;
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

export function handle(fn) {
  return async (context) => {
    try {
      return await fn(context);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: "Something went wrong on our end. Please try again later." }, 500);
    }
  };
}

export const now = () => new Date().toISOString();
export const town = (env) => (env.TOWN || "bushnell-il").slice(0, 40);

export function randomId(bytes = 12) {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return [...raw].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function cleanText(value, max) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
}

export function validEmail(value) {
  const email = cleanText(value, 200).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

export function validBuildingId(value) {
  const id = cleanText(value, 80);
  return /^[a-z0-9][a-z0-9-]{0,79}$/.test(id) ? id : "";
}

export function creditLine(name) {
  return name ? `Photo donated by ${name}` : "Photo donated anonymously";
}

export async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) {
    if (env.DEV_SKIP_TURNSTILE === "1") return true;
    throw new HttpError(503, "Photo uploads are not set up yet (no bot check).");
  }
  if (!token) throw new HttpError(400, "Please finish the 'I am human' check.");
  const body = new FormData();
  body.append("secret", env.TURNSTILE_SECRET);
  body.append("response", token);
  if (ip) body.append("remoteip", ip);
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  const result = await response.json().catch(() => ({}));
  if (!result.success) throw new HttpError(403, "The 'I am human' check did not pass. Please try it again.");
  return true;
}

// Rule 9: at least 8 of 10 approved doubles the batch size; most denied drops it back to 10.
export function nextBatchSize(current, approved, denied) {
  const total = approved + denied;
  if (total === 0) return current;
  if (approved / total >= 0.8) return current * 2;
  if (denied / total > 0.5) return START_BATCH;
  return current;
}

// Called after a decision. When every photo in a closed batch is decided, apply rule 9 once.
export async function settleBatch(env, batchId) {
  const batch = await env.DB.prepare("SELECT * FROM batches WHERE id = ?").bind(batchId).first();
  if (!batch || batch.status === "decided") return null;
  const closed = batch.status === "submitted" || Date.parse(batch.created_at) < Date.now() - BATCH_UPLOAD_HOURS * 3600e3;
  if (!closed) return null;
  const counts = await env.DB.prepare(
    "SELECT status, COUNT(*) AS n FROM submissions WHERE batch_id = ? GROUP BY status",
  ).bind(batchId).all();
  const tally = { pending: 0, approved: 0, denied: 0 };
  for (const row of counts.results) tally[row.status] = row.n;
  if (tally.pending > 0 || tally.approved + tally.denied === 0) return null;
  const contributor = await env.DB.prepare("SELECT batch_size FROM contributors WHERE email = ?").bind(batch.email).first();
  const before = contributor?.batch_size || START_BATCH;
  const after = nextBatchSize(before, tally.approved, tally.denied);
  const outcome = `${tally.approved} approved, ${tally.denied} denied; batch size ${before} -> ${after}`;
  await env.DB.batch([
    env.DB.prepare("UPDATE contributors SET batch_size = ?, batches_reviewed = batches_reviewed + 1 WHERE email = ?").bind(after, batch.email),
    env.DB.prepare("UPDATE batches SET status = 'decided', decided_at = ?, outcome = ? WHERE id = ?").bind(now(), outcome, batchId),
  ]);
  return { before, after, ...tally };
}

// Rule 13: denied items are deleted after 30 days.
export async function purgeOldDenied(env) {
  const cutoff = new Date(Date.now() - DENIED_KEEP_DAYS * 86400e3).toISOString();
  const old = await env.DB.prepare(
    "SELECT id, r2_key FROM submissions WHERE status = 'denied' AND decided_at < ? LIMIT 50",
  ).bind(cutoff).all();
  for (const row of old.results) {
    await photoStore(env)?.delete(row.r2_key);
    await env.DB.prepare("DELETE FROM submissions WHERE id = ?").bind(row.id).run();
  }
  return old.results.length;
}

// ---- Cloudflare Access check for the admin API ----
let certCache = { at: 0, keys: [] };

function b64urlBytes(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function cookie(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(/;\s*/)) {
    const [key, ...rest] = part.split("=");
    if (key === name) return rest.join("=");
  }
  return "";
}

const list = (text) => String(text || "").toLowerCase().split(/[\s,]+/).filter(Boolean);

// Checks an Access token against the given signing keys: signature, audience,
// issuer and expiry. Returns the claims. `keys` is the team's /cdn-cgi/access/certs list.
export async function verifyAccessToken(token, { team, aud, keys }) {
  const [head, body, sig] = String(token || "").split(".");
  if (!head || !body || !sig) throw new HttpError(401, "Please sign in again.");
  let header;
  let claims;
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlBytes(head)));
    claims = JSON.parse(new TextDecoder().decode(b64urlBytes(body)));
  } catch {
    throw new HttpError(401, "Please sign in again.");
  }
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk || header.alg !== "RS256") throw new HttpError(401, "Please sign in again.");
  let ok = false;
  try {
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(sig), new TextEncoder().encode(`${head}.${body}`));
  } catch {
    ok = false;
  }
  if (!ok) throw new HttpError(401, "Please sign in again.");
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(aud)) throw new HttpError(403, "This sign-in is not for this site.");
  if (claims.iss !== `https://${team}`) throw new HttpError(403, "This sign-in is not for this site.");
  if (!claims.exp || claims.exp * 1000 < Date.now()) throw new HttpError(401, "Your sign-in expired. Please sign in again.");
  return claims;
}

// Who is calling the admin API. Returns { kind: "person", email } for an allowed
// administrator, or { kind: "service", id } for an allowed Access service token.
// A service token can only use the rendering queue endpoints (see requirePerson).
export async function adminIdentity(request, env) {
  if (env.DEV_ADMIN_BYPASS === "1") {
    if (request.headers.get("x-dev-actor") === "service") return { kind: "service", id: "local-test-service.access" };
    return { kind: "person", email: "local-test-admin@example.invalid" };
  }
  // The password sign-in (admin.ustadt.com) is checked first; Cloudflare Access
  // (Google, on pages.dev, and the rendering-queue service token) still works.
  const signedIn = await sessionIdentity(request, env);
  if (signedIn) return signedIn;
  const token = request.headers.get("cf-access-jwt-assertion") || cookie(request, "CF_Authorization");
  if (!token && passwordLoginConfigured(env)) throw new HttpError(401, "Please sign in.");
  const team = (env.ACCESS_TEAM_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (!team || !env.ACCESS_AUD) throw new HttpError(503, "The admin sign-in is not set up yet.");
  if (!token) throw new HttpError(401, "Please sign in.");
  let keys = certCache.keys;
  let kid = "";
  try {
    kid = JSON.parse(new TextDecoder().decode(b64urlBytes(token.split(".")[0]))).kid;
  } catch {
    throw new HttpError(401, "Please sign in again.");
  }
  if (Date.now() - certCache.at > 10 * 60e3 || !keys.some((k) => k.kid === kid)) {
    const response = await fetch(`https://${team}/cdn-cgi/access/certs`);
    const certs = await response.json().catch(() => ({}));
    certCache = { at: Date.now(), keys: certs.keys || [] };
    keys = certCache.keys;
  }
  const claims = await verifyAccessToken(token, { team, aud: env.ACCESS_AUD, keys });
  return identityFromClaims(claims, env);
}

export function identityFromClaims(claims, env) {
  const email = String(claims.email || "").toLowerCase();
  if (email) {
    if (!list(env.ADMIN_EMAILS).includes(email)) throw new HttpError(403, "This account is not an administrator.");
    return { kind: "person", email };
  }
  // Access service tokens carry no email. Their Client ID is in common_name.
  const id = String(claims.common_name || "").toLowerCase();
  if (id && list(env.SERVICE_TOKEN_IDS).includes(id)) return { kind: "service", id };
  throw new HttpError(403, "This account is not an administrator.");
}

export function requirePerson(data) {
  if (data.admin?.kind !== "person") throw new HttpError(403, "This needs a signed-in administrator, not a service token.");
  return data.admin.email;
}

export function actorName(admin) {
  return admin.kind === "person" ? admin.email : `service:${admin.id}`;
}

// A JPEG that arrived with a request: at most 260 KB, JPEG magic bytes, GPS blanked.
export async function readJpegFile(file, label) {
  if (!file || typeof file === "string") throw new HttpError(400, `The ${label} picture is missing.`);
  if (file.size > MAX_ACCEPT_BYTES) throw new HttpError(413, `The ${label} picture is larger than 250 KB.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!(bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) {
    throw new HttpError(415, `The ${label} picture must be a JPEG.`);
  }
  stripGps(bytes);
  return bytes;
}
