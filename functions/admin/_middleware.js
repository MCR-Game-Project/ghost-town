// Runs for every /admin and /admin/* request, including the static HTML.
// On the public custom domain, send the browser to the Access-protected
// pages.dev host. Local wrangler and *.pages.dev pass through.
import { adminRedirectLocation } from "../../server/admin-host.js";

export async function onRequest(context) {
  const location = adminRedirectLocation(new URL(context.request.url));
  if (location) return Response.redirect(location, 302);
  return context.next();
}
