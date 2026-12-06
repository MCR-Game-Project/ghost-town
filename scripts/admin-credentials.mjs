// node scripts/admin-credentials.mjs [path]   (default /workspace/secrets/ghost-town-admin.env)
// Reads ADMIN_USER and ADMIN_PASSWORD from the secrets file and adds the two values
// the site needs: ADMIN_PASSWORD_HASH (salted PBKDF2) and ADMIN_SESSION_SECRET (random).
// Existing values are kept unless the password changed. Prints no secret values.
// To change the password, edit ADMIN_PASSWORD in the file and run this again; the
// session secret is replaced too, which signs out every device.
import { readFileSync, writeFileSync, chmodSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { hashPassword, verifyPassword, toB64url } from "../server/admin-session.js";

const path = process.argv[2] || "/workspace/secrets/ghost-town-admin.env";
const lines = readFileSync(path, "utf8").split("\n");
const get = (key) => {
  const line = lines.find((l) => l.startsWith(`${key}=`));
  return line ? line.slice(key.length + 1).trim() : "";
};
const set = (key, value) => {
  const i = lines.findIndex((l) => l.startsWith(`${key}=`));
  if (i >= 0) lines[i] = `${key}=${value}`;
  else lines.splice(lines.at(-1) === "" ? lines.length - 1 : lines.length, 0, `${key}=${value}`);
};

const user = get("ADMIN_USER");
const password = get("ADMIN_PASSWORD");
if (!user || !password) {
  console.error("ADMIN_USER and ADMIN_PASSWORD must be set in the file.");
  process.exit(1);
}
const oldHash = get("ADMIN_PASSWORD_HASH");
if (!oldHash || !(await verifyPassword(password, oldHash))) {
  set("ADMIN_PASSWORD_HASH", await hashPassword(password));
  set("ADMIN_SESSION_SECRET", toB64url(randomBytes(48)));
  console.log("Wrote a new password hash and session secret.");
} else {
  if (!get("ADMIN_SESSION_SECRET")) set("ADMIN_SESSION_SECRET", toB64url(randomBytes(48)));
  console.log("Password hash already matches; kept it.");
}
writeFileSync(path, lines.join("\n"), { mode: 0o600 });
chmodSync(path, 0o600);
