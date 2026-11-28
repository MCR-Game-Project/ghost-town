// Every admin API call must carry a valid Cloudflare Access sign-in for an allowed email.
import { handle, adminEmail } from "../../../server/lib.js";

export const onRequest = handle(async (context) => {
  context.data.adminEmail = await adminEmail(context.request, context.env);
  return context.next();
});
