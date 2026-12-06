// Password sign-in for the admin pages (admin.ustadt.com).
//
// The site administrator signs in with an email and a password. The password
// is never stored: only a salted PBKDF2-SHA256 hash is, as a Pages secret.
// A correct sign-in sets a signed cookie (HMAC-SHA256) that lasts 30 days.
//
// Pages variables / secrets:
//   ADMIN_USER             the sign-in email (plain variable is fine)
//   ADMIN_PASSWORD_HASH    "pbkdf2-sha256:<iterations>:<salt>:<hash>" (secret)
//   ADMIN_SESSION_SECRET   long random text that signs the cookie (secret)
// Failed-attempt slowdown uses the PHOTOS_KV namespace when it is bound.
//
// This file must not import server/lib.js (lib.js imports this file).

const enc = new TextEncoder();

export const SESSION_COOKIE = "ot_admin";
export const SESSION_DAYS = 30;
export const COOKIE_PATH = "/admin";
// Cloudflare Workers refuses PBKDF2 above 100,000 iterations.
export const PBKDF2_ITERATIONS = 100000;
export const IP_FAILS_BEFORE_LOCK = 5;
export const IP_LOCK_MINUTES = 15;
export const GLOBAL_FAILS_PER_HOUR = 60;

export function toB64url(bytes) {
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(text) {
  const b64 = String(text).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64 + "===".slice((b64.length + 3) % 4)), (c) => c.charCodeAt(0));
}

// Compares two byte arrays of any length without stopping at the first difference.
export function timingSafeEqual(a, b) {
  const x = a instanceof Uint8Array ? a : enc.encode(String(a));
  const y = b instanceof Uint8Array ? b : enc.encode(String(b));
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i += 1) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}

export async function hashPassword(password, { salt = crypto.getRandomValues(new Uint8Array(16)), iterations = PBKDF2_ITERATIONS } = {}) {
  const bits = await pbkdf2(String(password), salt, iterations);
  return `pbkdf2-sha256:${iterations}:${toB64url(salt)}:${toB64url(bits)}`;
}

// True when the password matches the stored hash. Never throws on a bad hash.
export async function verifyPassword(password, stored) {
  const [scheme, iterText, saltText, hashText] = String(stored || "").split(":");
  const iterations = Number(iterText);
  if (scheme !== "pbkdf2-sha256" || !Number.isInteger(iterations) || iterations < 1 || iterations > PBKDF2_ITERATIONS || !saltText || !hashText) {
    return false;
  }
  try {
    const bits = await pbkdf2(String(password), fromB64url(saltText), iterations);
    return timingSafeEqual(bits, fromB64url(hashText));
  } catch {
    return false;
  }
}

export const normalizeEmail = (value) => String(value || "").trim().toLowerCase();

export function passwordLoginConfigured(env) {
  return Boolean(normalizeEmail(env.ADMIN_USER) && env.ADMIN_PASSWORD_HASH && String(env.ADMIN_SESSION_SECRET || "").length >= 16);
}

// Checks the email and password. The password hash is always worked out, even
// when the email is wrong, so the time taken does not give the email away.
export async function checkLogin(env, email, password) {
  const emailOk = timingSafeEqual(await sha256Bytes(normalizeEmail(email)), await sha256Bytes(normalizeEmail(env.ADMIN_USER)));
  const passwordOk = await verifyPassword(password, env.ADMIN_PASSWORD_HASH);
  return emailOk && passwordOk;
}

async function sha256Bytes(text) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

async function hmacKey(env) {
  // The hash is part of the key, so changing the password signs everyone out.
  return crypto.subtle.importKey("raw", enc.encode(`${env.ADMIN_SESSION_SECRET}|${env.ADMIN_PASSWORD_HASH}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signSession(env, { email = env.ADMIN_USER, days = SESSION_DAYS, nowMs = Date.now() } = {}) {
  const payload = toB64url(enc.encode(JSON.stringify({ e: normalizeEmail(email), x: Math.floor(nowMs / 1000) + days * 86400 })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(env), enc.encode(payload)));
  return `${payload}.${toB64url(sig)}`;
}

// Returns { kind: "person", email, via: "password" } for a good cookie value, else null.
export async function verifySession(env, token, nowMs = Date.now()) {
  if (!passwordLoginConfigured(env)) return null;
  const [payload, sig] = String(token || "").split(".");
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(env), fromB64url(sig), enc.encode(payload));
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    if (!claims.x || claims.x * 1000 < nowMs) return null;
    if (claims.e !== normalizeEmail(env.ADMIN_USER)) return null;
    return { kind: "person", email: claims.e, via: "password" };
  } catch {
    return null;
  }
}

export function readCookie(request, name) {
  for (const part of (request.headers.get("cookie") || "").split(/;\s*/)) {
    const [key, ...rest] = part.split("=");
    if (key === name) return rest.join("=");
  }
  return "";
}

export async function sessionIdentity(request, env) {
  return verifySession(env, readCookie(request, SESSION_COOKIE));
}

function secureFlag(url) {
  // Browsers keep Secure cookies on https only. Plain http://localhost is for testing.
  return new URL(url).protocol === "https:" ? "; Secure" : "";
}

export function sessionCookieHeader(url, token) {
  return `${SESSION_COOKIE}=${token}; Path=${COOKIE_PATH}; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; SameSite=Lax${secureFlag(url)}`;
}

export function clearCookieHeader(url) {
  return `${SESSION_COOKIE}=; Path=${COOKIE_PATH}; Max-Age=0; HttpOnly; SameSite=Lax${secureFlag(url)}`;
}

// A browser form post or fetch from another site carries an Origin that is not
// this host. Requests with no Origin (curl, same-site navigations) pass.
export function sameOriginOk(request) {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return origin !== "null";
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

// Only send people back to a page inside /admin.
export function safeNext(value) {
  const text = String(value || "");
  if (!/^\/admin(\/|$|\?)/.test(text) || text.startsWith("//") || text.includes("\\") || /[\r\n]/.test(text)) return "/admin/";
  if (/^\/admin\/(login|logout)(\/|$|\?)/.test(text)) return "/admin/";
  return text;
}

// ---- Failed-attempt slowdown (Workers KV) ----
const failKey = async (ip) => `adminlogin:ip:${toB64url((await sha256Bytes(String(ip || "unknown"))).slice(0, 12))}`;
const GLOBAL_KEY = "adminlogin:all";

async function readJson(kv, key) {
  try {
    return JSON.parse((await kv.get(key)) || "null");
  } catch {
    return null;
  }
}

// { locked: false } or { locked: true, retryAfterSeconds }
export async function loginLockState(env, ip, nowMs = Date.now()) {
  const kv = env.PHOTOS_KV;
  if (!kv) return { locked: false };
  const mine = await readJson(kv, await failKey(ip));
  if (mine?.until > nowMs) return { locked: true, retryAfterSeconds: Math.ceil((mine.until - nowMs) / 1000) };
  const all = await readJson(kv, GLOBAL_KEY);
  if (all && all.n >= GLOBAL_FAILS_PER_HOUR && all.start + 3600e3 > nowMs) {
    return { locked: true, retryAfterSeconds: Math.ceil((all.start + 3600e3 - nowMs) / 1000) };
  }
  return { locked: false };
}

export async function recordLoginFailure(env, ip, nowMs = Date.now()) {
  const kv = env.PHOTOS_KV;
  if (!kv) return;
  const key = await failKey(ip);
  const mine = (await readJson(kv, key)) || { n: 0, until: 0 };
  mine.n += 1;
  if (mine.n >= IP_FAILS_BEFORE_LOCK) mine.until = nowMs + IP_LOCK_MINUTES * 60e3;
  await kv.put(key, JSON.stringify(mine), { expirationTtl: 3600 });
  let all = await readJson(kv, GLOBAL_KEY);
  if (!all || all.start + 3600e3 <= nowMs) all = { n: 0, start: nowMs };
  all.n += 1;
  await kv.put(GLOBAL_KEY, JSON.stringify(all), { expirationTtl: 3600 });
}

export async function clearLoginFailures(env, ip) {
  if (env.PHOTOS_KV) await env.PHOTOS_KV.delete(await failKey(ip));
}
