// Sign out: clears the password sign-in cookie and goes back to the sign-in page.
import { clearCookieHeader, sameOriginOk } from "../../server/admin-session.js";

export async function onRequestPost({ request }) {
  if (!sameOriginOk(request)) return new Response("That request did not come from this site.", { status: 403 });
  const url = new URL(request.url);
  return new Response(null, {
    status: 303,
    headers: { location: new URL("/admin/login", url).toString(), "set-cookie": clearCookieHeader(url), "cache-control": "no-store" },
  });
}
