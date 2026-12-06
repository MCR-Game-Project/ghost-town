// The sign-in page for admin.ustadt.com. GET shows the form; POST checks it.
import {
  checkLogin, clearLoginFailures, loginLockState, passwordLoginConfigured, recordLoginFailure,
  safeNext, sameOriginOk, sessionCookieHeader, sessionIdentity, signSession,
} from "../../server/admin-session.js";
import { loginPage } from "../../server/login-page.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function page(status, args, extra = {}) {
  return new Response(loginPage(args), {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const next = safeNext(url.searchParams.get("next"));
  if (await sessionIdentity(request, env)) return Response.redirect(new URL(next, url).toString(), 302);
  if (!passwordLoginConfigured(env)) return page(503, { next, message: "Sign-in is not set up yet." });
  return page(200, { next });
}

export async function onRequestPost({ request, env }) {
  const url = new URL(request.url);
  if (!sameOriginOk(request)) return page(403, { message: "That request did not come from this site. Please try again." });
  const form = await request.formData().catch(() => null);
  const next = safeNext(form?.get("next"));
  const email = String(form?.get("email") || "").slice(0, 200);
  const password = String(form?.get("password") || "").slice(0, 200);
  if (!passwordLoginConfigured(env)) return page(503, { next, message: "Sign-in is not set up yet." });

  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const lock = await loginLockState(env, ip);
  if (lock.locked) {
    const minutes = Math.max(1, Math.ceil(lock.retryAfterSeconds / 60));
    return page(429, { next, email, message: `Too many tries. Please wait about ${minutes} minute${minutes === 1 ? "" : "s"} and try again.` }, { "retry-after": String(lock.retryAfterSeconds) });
  }

  if (!(await checkLogin(env, email, password))) {
    await recordLoginFailure(env, ip);
    await sleep(Number(env.ADMIN_LOGIN_DELAY_MS ?? 800));
    return page(401, { next, email, message: "That email or password is not right." });
  }

  await clearLoginFailures(env, ip);
  const token = await signSession(env);
  return new Response(null, {
    status: 303,
    headers: { location: new URL(next, url).toString(), "set-cookie": sessionCookieHeader(url, token), "cache-control": "no-store" },
  });
}
