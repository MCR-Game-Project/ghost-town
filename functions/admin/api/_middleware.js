// Every admin API call must carry a valid Cloudflare Access sign-in: either an
// allowed administrator email, or an allowed service token (rendering queue only).
import { handle, adminIdentity } from "../../../server/lib.js";

export const onRequest = handle(async (context) => {
  context.data.admin = await adminIdentity(context.request, context.env);
  return context.next();
});
