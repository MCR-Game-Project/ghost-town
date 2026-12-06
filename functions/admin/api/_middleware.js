// Every admin API call must carry a valid sign-in: the password session cookie
// (admin.ustadt.com), or a Cloudflare Access sign-in with an allowed administrator
// email, or an allowed Access service token (rendering queue only).
import { handle, adminIdentity, HttpError } from "../../../server/lib.js";
import { sameOriginOk } from "../../../server/admin-session.js";

export const onRequest = handle(async (context) => {
  const admin = await adminIdentity(context.request, context.env);
  const { method } = context.request;
  // The cookie is SameSite=Lax; this also refuses a cross-site form or fetch that sends changes.
  if (admin.via === "password" && !["GET", "HEAD", "OPTIONS"].includes(method) && !sameOriginOk(context.request)) {
    throw new HttpError(403, "That request did not come from this site.");
  }
  context.data.admin = admin;
  return context.next();
});
