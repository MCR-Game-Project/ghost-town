// Who is signed in, and how. The admin pages use it to show the Sign out button
// only for the password sign-in.
import { handle, json } from "../../../server/lib.js";

export const onRequestGet = handle(async ({ data }) => {
  const admin = data.admin;
  return json({ kind: admin.kind, email: admin.email || null, via: admin.via || (admin.kind === "service" ? "service" : "google") });
});
