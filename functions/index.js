// Only the front door of admin.ustadt.com needs code: "/" goes to the admin pages.
// Every other host gets the public walk exactly as before.
import { isAdminSignInHost } from "../server/admin-host.js";

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (isAdminSignInHost(url.hostname)) return Response.redirect(new URL("/admin/", url).toString(), 302);
  return context.next();
}
