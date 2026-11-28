// node scripts/test-access.mjs   (npm run test:access)
// Checks the Cloudflare Access token rules with a throwaway signing key:
// real signatures, audience, issuer, expiry, the admin email list, and the
// service-token rule. No network.
import { verifyAccessToken, identityFromClaims, requirePerson, actorName } from "../server/lib.js";

let fail = 0;
const check = (ok, msg) => {
  if (!ok) fail += 1;
  console.log(ok ? "PASS" : "FAIL", msg);
};
const b64 = (obj) => Buffer.from(typeof obj === "string" ? obj : JSON.stringify(obj)).toString("base64url");

const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const other = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
const keys = [jwk];
const team = "ustadt.cloudflareaccess.com";
const aud = "aud-tag-123";
const env = { ADMIN_EMAILS: "mcr@steinjager.com", SERVICE_TOKEN_IDS: "abc123.access" };

async function sign(claims, key = pair.privateKey, kid = "k1") {
  const head = b64({ alg: "RS256", kid, typ: "JWT" });
  const body = b64(claims);
  const sig = Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${body}`))).toString("base64url");
  return `${head}.${body}.${sig}`;
}
const good = { aud: [aud], iss: `https://${team}`, exp: Math.floor(Date.now() / 1000) + 3600 };
async function rejects(token, status, msg) {
  try {
    await verifyAccessToken(token, { team, aud, keys });
    check(false, `${msg} (was accepted)`);
  } catch (error) {
    check(error.status === status, `${msg} -> ${error.status}`);
  }
}

const personToken = await sign({ ...good, email: "mcr@steinjager.com" });
const claims = await verifyAccessToken(personToken, { team, aud, keys });
check(claims.email === "mcr@steinjager.com", "valid administrator token is accepted");
const me = identityFromClaims(claims, env);
check(me.kind === "person" && me.email === "mcr@steinjager.com", "mcr@steinjager.com is an administrator");
check(requirePerson({ admin: me }) === "mcr@steinjager.com", "a person may approve and review");
check(identityFromClaims({ email: "MCR@Steinjager.com" }, env).kind === "person", "email match ignores capitals");

try { identityFromClaims({ email: "someone@example.com" }, env); check(false, "other email accepted"); } catch (e) { check(e.status === 403, "an email not on the list is refused -> 403"); }
try { identityFromClaims({ email: "mcr@steinjager.com" }, { ADMIN_EMAILS: "" }); check(false, "empty list accepted"); } catch (e) { check(e.status === 403, "an empty ADMIN_EMAILS refuses everyone -> 403"); }

const svc = identityFromClaims({ common_name: "abc123.access" }, env);
check(svc.kind === "service" && svc.id === "abc123.access", "an allowed service token is recognised");
check(actorName(svc) === "service:abc123.access", "service actions are recorded as service:<id>");
try { requirePerson({ admin: svc }); check(false, "service token could review"); } catch (e) { check(e.status === 403, "a service token cannot approve, deny or review -> 403"); }
try { identityFromClaims({ common_name: "evil.access" }, env); check(false, "unknown token accepted"); } catch (e) { check(e.status === 403, "an unknown service token is refused -> 403"); }
try { identityFromClaims({ common_name: "abc123.access" }, { ADMIN_EMAILS: "mcr@steinjager.com" }); check(false, "no SERVICE_TOKEN_IDS accepted"); } catch (e) { check(e.status === 403, "service tokens are refused until SERVICE_TOKEN_IDS is set -> 403"); }
try { identityFromClaims({}, env); check(false, "empty claims accepted"); } catch (e) { check(e.status === 403, "a token with neither email nor service id is refused -> 403"); }

await rejects(await sign({ ...good, email: "mcr@steinjager.com" }, other.privateKey), 401, "token signed with a different key is refused");
await rejects(await sign({ ...good, aud: ["wrong"], email: "mcr@steinjager.com" }), 403, "wrong audience is refused");
await rejects(await sign({ ...good, iss: "https://evil.cloudflareaccess.com", email: "mcr@steinjager.com" }), 403, "wrong issuer is refused");
await rejects(await sign({ ...good, exp: Math.floor(Date.now() / 1000) - 5, email: "mcr@steinjager.com" }), 401, "expired token is refused");
await rejects(await sign({ ...good, email: "mcr@steinjager.com" }, pair.privateKey, "unknown-kid"), 401, "unknown key id is refused");
await rejects("a.b.c", 401, "garbage token is refused");
await rejects(personToken.replace(/\.[^.]+$/, ".AAAA"), 401, "tampered signature is refused");
const svcToken = await sign({ ...good, common_name: "abc123.access" });
check((await verifyAccessToken(svcToken, { team, aud, keys })).common_name === "abc123.access", "service-token JWT verifies");
process.exit(fail ? 1 : 0);
