// node scripts/test-admin-login.mjs   (npm run test:admin-login)
// Password sign-in for admin.ustadt.com: hash, session cookie, sign-in page,
// failed-attempt slowdown, page and API gates, and the Google/Access fallback.
// Uses made-up credentials only. No network.
import {
  hashPassword, verifyPassword, checkLogin, signSession, verifySession, safeNext, sameOriginOk, timingSafeEqual,
  SESSION_COOKIE, IP_FAILS_BEFORE_LOCK, GLOBAL_FAILS_PER_HOUR,
} from "../server/admin-session.js";
import { adminIdentity, requirePerson } from "../server/lib.js";
import { onRequest as pagesGate } from "../functions/admin/_middleware.js";
import { onRequest as apiGate } from "../functions/admin/api/_middleware.js";
import { onRequestGet as loginGet, onRequestPost as loginPost } from "../functions/admin/login.js";
import { onRequestPost as logoutPost } from "../functions/admin/logout.js";
import { onRequestGet as meGet } from "../functions/admin/api/me.js";
import { onRequest as frontDoor } from "../functions/index.js";

let fail = 0;
const check = (ok, msg) => {
  if (!ok) fail += 1;
  console.log(ok ? "PASS" : "FAIL", msg);
};

const USER = "Test.Admin@Example.invalid";
const PASSWORD = "correct horse test only";
const kvStore = new Map();
const kv = {
  get: async (k) => kvStore.get(k) ?? null,
  put: async (k, v) => void kvStore.set(k, v),
  delete: async (k) => void kvStore.delete(k),
};
const hash = await hashPassword(PASSWORD);
const env = { ADMIN_USER: USER, ADMIN_PASSWORD_HASH: hash, ADMIN_SESSION_SECRET: "x".repeat(40), PHOTOS_KV: kv, ADMIN_LOGIN_DELAY_MS: "0" };
const HOST = "https://admin.ustadt.com";

// ---- hash ----
check(/^pbkdf2-sha256:100000:[\w-]+:[\w-]+$/.test(hash), "stored value is a salted PBKDF2-SHA256 hash with 100,000 rounds (no $ signs)");
check(!hash.includes(PASSWORD), "the hash does not contain the password");
check((await hashPassword(PASSWORD)) !== hash, "two hashes of one password differ (random salt)");
check(await verifyPassword(PASSWORD, hash), "right password verifies");
check(!(await verifyPassword(PASSWORD + "x", hash)), "wrong password is refused");
check(!(await verifyPassword("", hash)), "empty password is refused");
check(!(await verifyPassword(PASSWORD, "")) && !(await verifyPassword(PASSWORD, "nonsense")), "a missing or broken stored hash refuses everyone");
check(!(await verifyPassword(PASSWORD, hash.replace(":100000:", ":999999999:"))), "an out-of-range round count is refused");
check(timingSafeEqual("abc", "abc") && !timingSafeEqual("abc", "abd") && !timingSafeEqual("abc", "abcd"), "constant-time compare behaves");

// ---- email + password ----
check(await checkLogin(env, USER, PASSWORD), "right email and password pass");
check(await checkLogin(env, ` ${USER.toUpperCase()} `, PASSWORD), "email match ignores capitals and spaces");
check(!(await checkLogin(env, "someone@example.invalid", PASSWORD)), "wrong email is refused even with the right password");
check(!(await checkLogin(env, USER, "nope")), "wrong password is refused");
check(!(await checkLogin({ ...env, ADMIN_PASSWORD_HASH: "" }, USER, PASSWORD)), "no stored hash refuses everyone");

// ---- session cookie ----
const token = await signSession(env);
const good = await verifySession(env, token);
check(good?.kind === "person" && good.via === "password" && good.email === USER.toLowerCase(), "a signed cookie gives the administrator");
check((await verifySession(env, token.slice(0, -2) + "AA")) === null, "a tampered signature is refused");
const [payload] = token.split(".");
check((await verifySession(env, `${payload}.AAAA`)) === null && (await verifySession(env, "garbage")) === null && (await verifySession(env, "")) === null, "garbage cookies are refused");
const forged = Buffer.from(JSON.stringify({ e: "evil@example.invalid", x: 4102444800 })).toString("base64url");
check((await verifySession(env, `${forged}.${token.split(".")[1]}`)) === null, "a changed payload with an old signature is refused");
const old = await signSession(env, { nowMs: Date.now() - 31 * 86400e3 });
check((await verifySession(env, old)) === null, "a cookie older than 30 days is refused");
const day29 = await signSession(env, { nowMs: Date.now() - 29 * 86400e3 });
check((await verifySession(env, day29)) !== null, "a cookie 29 days old still works");
check((await verifySession({ ...env, ADMIN_SESSION_SECRET: "y".repeat(40) }, token)) === null, "a cookie signed with another secret is refused");
check((await verifySession({ ...env, ADMIN_PASSWORD_HASH: await hashPassword("new password") }, token)) === null, "changing the password signs every device out");
check((await verifySession({ ...env, ADMIN_USER: "other@example.invalid" }, token)) === null, "changing the sign-in email signs every device out");
check((await verifySession({ ...env, ADMIN_SESSION_SECRET: "short" }, token)) === null, "a too-short session secret turns sign-in off");

// ---- helpers ----
check(safeNext("/admin/renderings.html?status=ready") === "/admin/renderings.html?status=ready", "next keeps an admin page and query");
for (const bad of ["https://evil.example/admin/", "//evil.example", "/other", "/admin/login", "/admin/logout", "/adminx", "/admin/\\evil", "", null, "/admin/%0d%0a"]) {
  const out = safeNext(bad);
  check(out === "/admin/" || out === "/admin/%0d%0a", `next ${JSON.stringify(bad)} is not followed`);
}
const post = (extra) => new Request(`${HOST}/admin/api/decide`, { method: "POST", ...extra });
check(sameOriginOk(post({})) && sameOriginOk(post({ headers: { origin: HOST } })), "same-site and no-Origin posts pass");
check(!sameOriginOk(post({ headers: { origin: "https://evil.example" } })) && !sameOriginOk(post({ headers: { origin: "null" } })), "cross-site posts are refused");

// ---- sign-in page and form ----
const cookieOf = (res) => (res.headers.get("set-cookie") || "").split(";")[0];
const form = (fields, headers = {}) => new Request(`${HOST}/admin/login`, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": "203.0.113.5", ...headers },
  body: new URLSearchParams(fields),
});
const page = await loginGet({ request: new Request(`${HOST}/admin/login?next=%2Fadmin%2Frenderings.html`), env });
const html = await page.text();
check(page.status === 200 && html.includes('type="password"') && html.includes('name="email"') && html.includes("/admin/renderings.html"), "sign-in page shows email and password boxes and keeps next");
check(page.headers.get("cache-control") === "no-store" && !html.includes(PASSWORD) && !html.includes(hash), "sign-in page is not cached and holds no secrets");
check((await loginGet({ request: new Request(`${HOST}/admin/login`), env: { ...env, ADMIN_PASSWORD_HASH: "" } })).status === 503, "sign-in says 'not set up' (503) when the secrets are missing");

const bad = await loginPost({ request: form({ email: USER, password: "wrong", next: "/admin/" }), env });
check(bad.status === 401 && !bad.headers.get("set-cookie") && (await bad.text()).includes("That email or password is not right."), "wrong password -> 401, plain message, no cookie");
const xsite = await loginPost({ request: form({ email: USER, password: PASSWORD }, { origin: "https://evil.example" }), env });
check(xsite.status === 403 && !xsite.headers.get("set-cookie"), "a sign-in posted from another site is refused");

const ok = await loginPost({ request: form({ email: USER.toUpperCase(), password: PASSWORD, next: "/admin/renderings.html?status=ready" }), env });
const setCookie = ok.headers.get("set-cookie");
check(ok.status === 303 && ok.headers.get("location") === `${HOST}/admin/renderings.html?status=ready`, "right sign-in -> 303 to the page asked for");
check(setCookie.startsWith(`${SESSION_COOKIE}=`) && /HttpOnly/.test(setCookie) && /; Secure/.test(setCookie) && /SameSite=Lax/.test(setCookie) && /Max-Age=2592000/.test(setCookie) && /Path=\/admin/.test(setCookie), "cookie is HttpOnly, Secure, SameSite=Lax, 30 days, on /admin");
check(!setCookie.includes(PASSWORD), "cookie does not contain the password");
const evilNext = await loginPost({ request: form({ email: USER, password: PASSWORD, next: "https://evil.example/" }), env });
check(evilNext.headers.get("location") === `${HOST}/admin/`, "an outside next address is ignored");
const loggedIn = cookieOf(ok);
const again = await loginGet({ request: new Request(`${HOST}/admin/login?next=/admin/`, { headers: { cookie: loggedIn } }), env });
check(again.status === 302 && again.headers.get("location") === `${HOST}/admin/`, "visiting the sign-in page while signed in goes on to the admin");

// ---- failed-attempt slowdown ----
kvStore.clear();
const attempt = (ip, password = "wrong") => loginPost({ request: form({ email: USER, password }, { "cf-connecting-ip": ip }), env });
for (let i = 0; i < IP_FAILS_BEFORE_LOCK; i += 1) await attempt("198.51.100.7");
const locked = await attempt("198.51.100.7", PASSWORD);
check(locked.status === 429 && !locked.headers.get("set-cookie") && Number(locked.headers.get("retry-after")) > 0, `after ${IP_FAILS_BEFORE_LOCK} misses that address is locked, even with the right password -> 429`);
check([...kvStore.keys()].every((k) => !k.includes("198.51.100.7")), "the address is stored hashed, not as text");
check((await attempt("198.51.100.8", PASSWORD)).status === 303, "another address can still sign in");
kvStore.clear();
for (let i = 0; i < GLOBAL_FAILS_PER_HOUR; i += 1) await attempt(`192.0.2.${i % 250}.${i}`.slice(0, 40));
check((await attempt("203.0.113.99", PASSWORD)).status === 429, `after ${GLOBAL_FAILS_PER_HOUR} misses in an hour from anywhere, sign-in pauses for everyone -> 429`);
kvStore.clear();

// ---- page gate ----
const gate = async (url, { cookie, e = env } = {}) => {
  let next = false;
  const response = await pagesGate({ env: e, request: new Request(url, { headers: cookie ? { cookie } : {} }), next: async () => { next = true; return new Response("page"); } });
  return { response, next };
};
const noCookie = await gate(`${HOST}/admin/renderings.html?status=ready`);
check(noCookie.response.status === 302 && !noCookie.next && noCookie.response.headers.get("location") === `${HOST}/admin/login?next=${encodeURIComponent("/admin/renderings.html?status=ready")}`, "admin page with no cookie -> sign-in page, keeping the page asked for");
const withCookie = await gate(`${HOST}/admin/`, { cookie: loggedIn });
check(withCookie.next && withCookie.response.status === 200 && withCookie.response.headers.get("cache-control") === "private, no-store", "admin page with a good cookie opens (and is not cached)");
check((await gate(`${HOST}/admin/`, { cookie: `${SESSION_COOKIE}=forged.value` })).response.status === 302, "admin page with a forged cookie -> sign-in page");
check((await gate(`${HOST}/admin/login`)).next && (await gate(`${HOST}/admin/api/me`)).next, "sign-in page and the API (own check) are let through");
check((await gate("https://ghost-town-cbu.pages.dev/admin/")).next, "pages.dev (Cloudflare Access with Google) is left as before");
check((await gate("http://localhost:8788/admin/", { e: { ...env, DEV_ADMIN_BYPASS: "1" } })).next, "local test bypass still works");
check((await gate("http://localhost:8788/admin/")).response.status === 302, "local without the bypass needs the sign-in too");
const bounce = await gate("https://bushnell.il.ustadt.com/admin/?x=1");
check(bounce.response.headers.get("location") === `${HOST}/admin/?x=1` && !bounce.next, "/admin on bushnell.il.ustadt.com -> admin.ustadt.com");

// ---- front door ----
const door = async (url) => {
  let next = false;
  const response = await frontDoor({ request: new Request(url), next: async () => { next = true; return new Response("walk"); } });
  return { response, next };
};
const root = await door(`${HOST}/`);
check(root.response.status === 302 && root.response.headers.get("location") === `${HOST}/admin/` && !root.next, "admin.ustadt.com/ -> /admin/");
check((await door("https://bushnell.il.ustadt.com/")).next, "the public walk's front page is untouched");

// ---- API gate ----
const apiCall = async (url, init = {}, e = env) => {
  const data = {};
  const response = await apiGate({ env: e, request: new Request(url, init), data, next: async () => new Response("ok") });
  return { response, data };
};
const noAuth = await apiCall(`${HOST}/admin/api/submissions`);
check(noAuth.response.status === 401, "API with no sign-in -> 401");
const viaCookie = await apiCall(`${HOST}/admin/api/submissions`, { headers: { cookie: loggedIn } });
check(viaCookie.response.status === 200 && viaCookie.data.admin.kind === "person" && requirePerson(viaCookie.data) === USER.toLowerCase(), "API with the cookie -> signed-in administrator (can approve, deny, review)");
check((await apiCall(`${HOST}/admin/api/decide`, { method: "POST", headers: { cookie: loggedIn, origin: HOST } })).response.status === 200, "API change from this site with the cookie works");
check((await apiCall(`${HOST}/admin/api/decide`, { method: "POST", headers: { cookie: loggedIn, origin: "https://evil.example" } })).response.status === 403, "API change from another site with the cookie -> 403");
check((await apiCall(`${HOST}/admin/api/submissions`, { headers: { cookie: `${SESSION_COOKIE}=forged.value` } })).response.status === 401, "API with a forged cookie -> 401");
const me = await meGet({ data: viaCookie.data });
check((await me.json()).via === "password", "/admin/api/me says the sign-in is by password");

// ---- Access (Google, service token) still works next to the password ----
const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
async function accessJwt(claims) {
  const head = b64({ alg: "RS256", kid: "k1", typ: "JWT" });
  const body = b64({ aud: ["aud-1"], iss: "https://team.cloudflareaccess.com", exp: Math.floor(Date.now() / 1000) + 600, ...claims });
  const sig = Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(`${head}.${body}`))).toString("base64url");
  return `${head}.${body}.${sig}`;
}
const realFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }));
const accessEnv = { ...env, ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com", ACCESS_AUD: "aud-1", ADMIN_EMAILS: "mcr@steinjager.com", SERVICE_TOKEN_IDS: "svc.access" };
const g = await adminIdentity(new Request("https://ghost-town-cbu.pages.dev/admin/api/queue", { headers: { "cf-access-jwt-assertion": await accessJwt({ email: "mcr@steinjager.com" }) } }), accessEnv);
check(g.kind === "person" && g.email === "mcr@steinjager.com", "Google sign-in through Cloudflare Access still gives the administrator");
const s = await adminIdentity(new Request("https://ghost-town-cbu.pages.dev/admin/api/queue", { headers: { "cf-access-jwt-assertion": await accessJwt({ common_name: "svc.access" }) } }), accessEnv);
check(s.kind === "service", "the rendering-queue service token still works");
let refused = 0;
try { await adminIdentity(new Request("https://ghost-town-cbu.pages.dev/admin/api/queue", { headers: { "cf-access-jwt-assertion": await accessJwt({ email: "stranger@example.invalid" }) } }), accessEnv); } catch (e) { refused = e.status; }
check(refused === 403, "an Access sign-in from a stranger is still refused -> 403");
globalThis.fetch = realFetch;
let notSetUp = 0;
try { await adminIdentity(new Request("https://x.pages.dev/admin/api/queue"), { ADMIN_EMAILS: "mcr@steinjager.com" }); } catch (e) { notSetUp = e.status; }
check(notSetUp === 503, "with neither sign-in set up the API still says 503");

// ---- sign out ----
const out = await logoutPost({ request: new Request(`${HOST}/admin/logout`, { method: "POST", headers: { cookie: loggedIn } }) });
check(out.status === 303 && out.headers.get("location") === `${HOST}/admin/login` && /Max-Age=0/.test(out.headers.get("set-cookie")) && out.headers.get("set-cookie").startsWith(`${SESSION_COOKIE}=;`), "sign out clears the cookie and goes to the sign-in page");
check((await logoutPost({ request: new Request(`${HOST}/admin/logout`, { method: "POST", headers: { origin: "https://evil.example" } }) })).status === 403, "sign out from another site is refused");

process.exit(fail ? 1 : 0);
