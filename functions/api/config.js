import { handle, json, photoStore, START_BATCH, MAX_BYTES, MAX_ACCEPT_BYTES, TERMS_VERSION } from "../../server/lib.js";

export const onRequestGet = handle(async ({ env }) =>
  json({
    ready: Boolean(env.DB && photoStore(env) && (env.TURNSTILE_SECRET || env.DEV_SKIP_TURNSTILE === "1")),
    turnstileSiteKey: env.TURNSTILE_SITEKEY || "",
    startBatch: START_BATCH,
    maxBytes: MAX_BYTES,
    acceptBytes: MAX_ACCEPT_BYTES,
    termsVersion: TERMS_VERSION,
  }),
);
