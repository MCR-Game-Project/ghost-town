// Runs for every /admin and /admin/* request, including the static HTML.
// 1. On a public host (bushnell.il.ustadt.com and the like), send the browser to
//    https://admin.ustadt.com. Local wrangler and *.pages.dev pass through.
// 2. On admin.ustadt.com (and local wrangler), the admin pages need the password
//    sign-in. No cookie means the sign-in page. The sign-in page, sign-out and
//    /admin/api/* (which has its own check) are let through.
// *.pages.dev is wrapped by Cloudflare Access (Google), so it is left as before.
import { adminRedirectLocation, isPagesDevHost } from "../../server/admin-host.js";
import { sessionIdentity } from "../../server/admin-session.js";

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const location = adminRedirectLocation(url);
  if (location) return Response.redirect(location, 302);
  if (isPagesDevHost(url.hostname)) return context.next();

  const path = url.pathname;
  if (path === "/admin/login" || path === "/admin/logout" || path.startsWith("/admin/api/")) return context.next();
  if (context.env.DEV_ADMIN_BYPASS === "1") return context.next();
  if (await sessionIdentity(context.request, context.env)) {
    const response = await context.next();
    const guarded = new Response(response.body, response);
    guarded.headers.set("cache-control", "private, no-store");
    return guarded;
  }
  const next = encodeURIComponent(`${path}${url.search}`);
  return Response.redirect(new URL(`/admin/login?next=${next}`, url).toString(), 302);
}
