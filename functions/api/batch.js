// Start a batch: checks the bot test, the terms box, the email and the batch limit.
import {
  handle, json, HttpError, ensureSchema, verifyTurnstile, cleanText, validEmail, randomId, sha256,
  now, town, photoStore, START_BATCH, TERMS_VERSION, BATCH_UPLOAD_HOURS,
} from "../../server/lib.js";

export const onRequestPost = handle(async ({ request, env }) => {
  await ensureSchema(env);
  if (!photoStore(env)) throw new HttpError(503, "Photo uploads are not set up yet (no photo storage).");
  const body = await request.json().catch(() => null);
  if (!body) throw new HttpError(400, "The form did not arrive. Please try again.");
  if (body.agree !== true || body.termsVersion !== TERMS_VERSION) {
    throw new HttpError(400, "Please read and check the box agreeing to the contributor terms.");
  }
  const email = validEmail(body.email);
  if (!email) throw new HttpError(400, "Please enter a working email address.");
  const credit = body.credit === "name" ? cleanText(body.creditName, 80) : "";
  if (body.credit === "name" && !credit) throw new HttpError(400, "Please enter your name as it should appear, or choose anonymous.");
  if (body.credit !== "name" && body.credit !== "anonymous") throw new HttpError(400, "Please choose credit by name or anonymous.");
  const planned = Number(body.count);
  if (!Number.isInteger(planned) || planned < 1) throw new HttpError(400, "Please choose at least one photo.");

  await verifyTurnstile(env, body.turnstileToken, request.headers.get("cf-connecting-ip"));

  let contributor = await env.DB.prepare("SELECT * FROM contributors WHERE email = ?").bind(email).first();
  if (!contributor) {
    await env.DB.prepare("INSERT INTO contributors (email, batch_size, created_at) VALUES (?, ?, ?)")
      .bind(email, START_BATCH, now()).run();
    contributor = { batch_size: START_BATCH };
  }
  const waiting = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM submissions s JOIN batches b ON b.id = s.batch_id
     WHERE b.email = ? AND s.status = 'pending'`,
  ).bind(email).first();
  if (waiting.n > 0) {
    throw new HttpError(409, `Your last batch (${waiting.n} photo${waiting.n === 1 ? "" : "s"} still waiting) is being reviewed. You can send the next batch once it has been reviewed.`);
  }
  const allowed = contributor.batch_size;
  if (planned > allowed) {
    throw new HttpError(400, `Your batch limit right now is ${allowed} photos. Please choose ${allowed} or fewer.`);
  }
  const id = randomId();
  const key = randomId(24);
  await env.DB.prepare(
    `INSERT INTO batches (id, town, email, credit_name, allowed, planned, key_hash, terms_version, terms_accepted_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, town(env), email, credit || null, allowed, planned, await sha256(key), TERMS_VERSION, now(), now()).run();
  return json({ batchId: id, key, allowed, uploadHours: BATCH_UPLOAD_HOURS });
});
