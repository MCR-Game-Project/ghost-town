// Settings for the rendering queue script. Token files are read only when
// the matching environment variable is unset. Never log the secret values.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const DEFAULT_OURTOWN_URL = "https://ghost-town-cbu.pages.dev";
export const DEFAULT_SECRETS_DIR = "/workspace/secrets";
export const CLIENT_ID_FILE = "ourtown-access-client-id.txt";
export const CLIENT_SECRET_FILE = "ourtown-access-client-secret.txt";

export function readSecretFile(path) {
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    return "";
  }
}

export function queueSettings(env = process.env) {
  const dir = env.OURTOWN_SECRETS_DIR || DEFAULT_SECRETS_DIR;
  return {
    url: (env.OURTOWN_URL || DEFAULT_OURTOWN_URL).replace(/\/$/, ""),
    clientId: env.CF_ACCESS_CLIENT_ID || readSecretFile(join(dir, CLIENT_ID_FILE)),
    clientSecret: env.CF_ACCESS_CLIENT_SECRET || readSecretFile(join(dir, CLIENT_SECRET_FILE)),
  };
}
