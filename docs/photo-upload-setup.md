# Photo uploads: Cloudflare setup (for Website Manager)

Branch `preview/photo-upload`. Nothing here is created yet. The code runs as
Cloudflare Pages Functions in `functions/` (shared code in `server/` and
`src/exif-strip.js`) on the existing Pages project **ghost-town**.

## What it does

- `/contribute.html`: public upload form (terms checkbox, credit by name or
  anonymous, email, building + street address + year/era + note per photo, Turnstile bot check).
  Every photo is converted in the browser to a JPEG under 250 KB (about 1600
  pixels on the long side) before it is sent. The server accepts only those JPEGs.
- `https://admin.ustadt.com/admin/` (password sign-in, 4c) or the fallback
  `https://ghost-town-cbu.pages.dev/admin/` (Google): the submissions table (sort,
  filter, search, statuses, a detail view with Approve, Approve with note and
  Deny). Works on a phone. The public custom domain redirects `/admin` to
  `https://admin.ustadt.com/admin/`.
- `https://ghost-town-cbu.pages.dev/admin/renderings.html`: the rendering review. Approving a photo opens a
  request to draw the building from it. The queue script posts the before and
  after pictures, and the administrator accepts, rejects, or asks for an
  improvement. **Accepting records the decision only. It never deploys.**
- The building card in the walk shows approved photos with "Photo donated by ...".
- Only `/api/*` and `/admin/*` run code. Every other page stays a static file.

## 1. D1 database (free, no card needed)

- Name: **ghost-town-photos**
- Create: `npx wrangler d1 create ghost-town-photos`
- Tables are created automatically on first use. `docs/photo-upload-schema.sql`
  shows the same schema for reference; running it is optional.
- Pages project ghost-town > Settings > Bindings > add **D1 database**:
  variable name **`DB`**, database `ghost-town-photos`. Add the same binding to
  Production and Preview.

## 2. Photo storage (KV by default)

Photos are stored as JPEGs under 250 KB, so 1 GB holds about 4,000 photos.

**A. Workers KV (default, no card needed).** 1 GB free, 1,000 writes a day.
- Namespace: **ghost-town-photos**. Create it with `npx wrangler kv namespace create ghost-town-photos`.
- Binding: **KV namespace**, variable name **`PHOTOS_KV`**.

**B. R2 bucket (optional later, 10 GB free).** Only if you need more space than
KV allows. Turning on R2 needs a payment method on file, even if you stay in
the free tier. Above the free tier, R2 costs $0.015 per GB-month, and egress
is free. Ask Mark first.
- Bucket name: **ghost-town-photos** (Standard storage class, not Infrequent Access)
- Create: `npx wrangler r2 bucket create ghost-town-photos`
- Binding: **R2 bucket**, variable name **`PHOTOS`**, bucket `ghost-town-photos`.
- Keep the bucket private. Do not turn on public access or an r2.dev URL.
  Photos are served only through `/api/image/<id>` after they are approved.
- If both are bound, the code uses KV (`PHOTOS_KV`). You can drop the KV
  binding later if you move everything to R2.

## 3. Turnstile bot check (free, no card needed)

- Dashboard > Turnstile > Add widget. Name: **Our Town uploads**. Hostnames:
  `bushnell.il.ustadt.com` and `ghost-town-cbu.pages.dev`. Mode: **Managed**.
- Pages project > Settings > Variables and Secrets:
  - `TURNSTILE_SITEKEY` = the site key (plain text)
  - `TURNSTILE_SECRET` = the secret key (**Secret** type)

## 4. Admin sign-in: Cloudflare Access with Google

Zero Trust Free covers up to 50 users and costs $0. To set up the organization
the first time, you **must enter a payment method**, but you won't be charged.
Ask Mark first.
1. Zero Trust > Settings: pick a team name, e.g. `ustadt`. That gives
   `ustadt.cloudflareaccess.com`.
2. Integrations > Identity providers > add **Google**. This needs a Google
   Cloud OAuth client. Its redirect URI is
   `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback`.
3. Access > Applications > Add > **Self-hosted**. Name: **Our Town admin**.
   - Public hostnames (paths). Add only the pages.dev hosts. The public walk is
     at `bushnell.il.ustadt.com`, which is a **DNS-only** CNAME on purpose (a
     two-level subdomain cannot use the free certificate when proxied), so
     Access cannot wrap that host. Do not add it to this application.
     - `ghost-town-cbu.pages.dev` path `admin`
     - `*.ghost-town-cbu.pages.dev` path `admin` (covers preview and deploy aliases)
     The Google sign-in admin stays at **https://ghost-town-cbu.pages.dev/admin/**
     as a fallback. Do **not** add `admin.ustadt.com` to this application (4c).
     A Pages Function sends any `/admin` request on another host (including the
     public custom domain) to `https://admin.ustadt.com/admin/` with a 302,
     keeping the path and query. Local development (`localhost`, `127.0.0.1`)
     and `*.pages.dev` are not redirected.
   - Login methods: Google only. Session: 24 hours.
   - Policy **Admins**: Action Allow, Include > Emails = **mcr@steinjager.com**.
   - Copy the application's **AUD tag**.
4. Pages variables:
   - `ACCESS_TEAM_DOMAIN` = `<team>.cloudflareaccess.com`
   - `ACCESS_AUD` = the AUD tag
   - `ADMIN_EMAILS` = **`mcr@steinjager.com`** (the same email or emails as the
     policy, comma-separated). The code checks this list too, and it refuses
     everyone when the list is empty.

The admin API checks the Access token itself: the signature, the AUD, the
issuer, the expiry, and the email (or the service-token Client ID). Even if an
Access path is missed, or a request reached the custom domain before the
redirect, the data stays locked.

### 4c. Password sign-in at admin.ustadt.com

The administrator opens **https://admin.ustadt.com** (it goes to
`/admin/`), signs in with an email and password, and gets every admin page:
photo submissions, approve / deny, and the rendering review. A good sign-in sets
a signed cookie (HttpOnly, Secure, SameSite=Lax, 30 days, path `/admin`). The
cookie, the Google/Access sign-in, and the rendering-queue service token are all
accepted by every `/admin` page and `/admin/api/*` endpoint. The page also has a
**Sign out** button.

- Domain: add `admin.ustadt.com` as a custom domain on the `ghost-town-cbu` Pages
  project, with a **proxied** CNAME `admin` -> `ghost-town-cbu.pages.dev` in the
  `ustadt.com` zone. It is one level under the apex, so the free Universal SSL
  certificate covers it. Cloudflare Access must **not** cover this host.
- Pages variables (Production):
  - `ADMIN_USER` = the sign-in email (plain text)
  - `ADMIN_PASSWORD_HASH` = salted PBKDF2-SHA256 hash, **secret** (never the password)
  - `ADMIN_SESSION_SECRET` = long random text, **secret**
  Sign-in stays off until all three are set. Changing the password hash or the
  session secret signs every device out.
- Make or change the credentials with `node scripts/admin-credentials.mjs`.
  It reads `ADMIN_USER` and `ADMIN_PASSWORD` from
  `/workspace/secrets/ghost-town-admin.env`, writes the hash and session secret
  back to that file, and prints no secret values. To change the password, edit
  `ADMIN_PASSWORD` in the file, run it again, and set the two secrets in Pages
  (`wrangler pages secret put ADMIN_PASSWORD_HASH --project-name ghost-town-cbu`,
  feeding the value from the file on standard input). **Never commit or paste
  the password, the hash, or the session secret.**
- Guessing: five wrong tries from one address lock that address for 15 minutes;
  60 wrong tries in an hour from anywhere pause sign-in for everyone until the
  hour is up (a cookie that is already signed in keeps working). This uses the
  `PHOTOS_KV` namespace. Every wrong try also waits about a second.
- The code is in `server/admin-session.js`, `functions/admin/login.js`,
  `functions/admin/logout.js` and `functions/admin/_middleware.js`. Test:
  `npm run test:admin-login`.

### 4b. Service token for the rendering queue (free, part of Zero Trust Free)

The queue script (`scripts/rendering-queue.mjs`) runs on a computer, not in a
browser, so it signs in with an Access **service token** instead of Google.
No new Cloudflare product and no extra cost.
1. Zero Trust > Access > Service auth > **Create service token**. Name:
   **Our Town rendering queue**. Pick a duration (a year, for example). Copy the
   **Client ID** and **Client Secret** now. The secret is shown only once.
2. Open the application **Our Town admin** > Policies > **Add a policy**. Name:
   **Rendering queue**. Action: **Service Auth** (not Allow). Include >
   Service Token = **Our Town rendering queue**. Save.
3. Pages variable `SERVICE_TOKEN_IDS` = the **Client ID** (several IDs can be
   separated with commas).
4. Give the Client ID and Secret to whoever runs the queue as environment
   variables. **Never commit them or paste them in a chat.**
   ```
   export CF_ACCESS_CLIENT_ID=...        # ends in .access
   export CF_ACCESS_CLIENT_SECRET=...
   export OURTOWN_URL=https://ghost-town-cbu.pages.dev   # the default
   ```
   If those two token variables are unset, the script reads
   `/workspace/secrets/ourtown-access-client-id.txt` and
   `/workspace/secrets/ourtown-access-client-secret.txt`. **Never commit those
   files or print the secret.**
5. When the token expires, Access starts refusing it. Create a new one (or
   Refresh in the dashboard), then update `SERVICE_TOKEN_IDS` and the two
   variables (or the secret files). To revoke it at once, delete the token or
   remove the policy.

What the service token may do: list rendering requests, download source
photos and its own images, and post results. It **cannot** approve, deny,
accept, reject, or open the submissions table. Those need a signed-in
administrator. Any other service token is refused even if Access let it in.

Queue commands (Node 18 or newer, from the repo root):
```
node scripts/rendering-queue.mjs list [--status requested|ready|accepted|rejected|cancelled]
node scripts/rendering-queue.mjs show <id> [--out DIR]     # saves the source photo as DIR/source.jpg
node scripts/rendering-queue.mjs post <id> --before before.jpg --after after.jpg \
     --summary "What changed" --branch preview/some-branch --commit abc1234
```
Pictures must be JPEG and 250 KB or less. Posting marks the request **ready**.
If the administrator asks for an improvement, the request becomes **requested**
again with the note, and the next post replaces the pictures.

How a request moves: approve a photo, the request is **requested**, the queue
posts, it is **ready**, then **accepted** or **rejected** (final), or **Ask for
improvement** (note required), then **requested** again as the next round.
Denying a photo later cancels its open request, and approving it again reopens
it. A photo whose building is "unknown" opens no request.

## 5. Other variables

- `TOWN` (optional) = `bushnell-il`. This is the default.
- **Never** set `DEV_ADMIN_BYPASS` or `DEV_SKIP_TURNSTILE` on Cloudflare. They
  are for local testing only. (`DEV_ADMIN_BYPASS` also lets a test send
  `x-dev-actor: service` to act as a service token.)

## 6. Deploying (important)

Pages only uploads Functions when `wrangler pages deploy` runs from the folder
that **contains `functions/`**, which is the repo worktree root:

```
cd /workspace/gt-deploy-rN          # worktree at the commit
npx vite build --base=/
npx wrangler pages deploy dist --project-name ghost-town --branch main
```

A staged copy of `dist` on its own deploys the static site with **no** upload
API. The upload page would then say "not switched on yet". No `_worker.js` is
created. Wrangler compiles `functions/` during the deploy.

Bindings and variables only take effect on the next deploy after you add them.
This project has no `wrangler.toml`. `wrangler pages deploy` does not need one
when the D1 (`DB`) and KV (`PHOTOS_KV`) bindings, and the Access and Turnstile
variables, are already set in the Pages project's dashboard. Adding a Wrangler
config file later would become the source of truth and could overwrite those
dashboard settings, so do not add one unless you mean to manage everything
from the file.

## Town setup field: `startYear`

The town's setup data, `public/data/bushnell-years.json`, now has a `startYear`
field next to `town` and `state`. The administrator sets it to the year the walk
opens at. For Bushnell it is **1854**, the first year.

- A `?year=` in the address (four digits, inside the data's years) still wins.
- Otherwise the walk opens at `startYear`.
- If `startYear` is missing, or is not a year inside the data, it opens at the
  earliest year in the data's `years` list.
- It never opens at year 0.
- The older `defaultYear` field is no longer read. It is left in the file
  untouched.

Test: `npm run test:start-year`.

## Database tables

Created automatically. `docs/photo-upload-schema.sql` lists all of them:
`contributors`, `batches`, `submissions` (uploads and decisions), and `renderings` and
`rendering_notes` (one rendering request per approved photo, and its history).
The before and after pictures are stored in the same KV namespace or bucket as the photos
(keys `bushnell-il/render/...`). Renderings add no new Cloudflare resource.

### Adding a column to a live D1 database

New installs get `street_address` from the `CREATE TABLE` in this schema. The
live database already has a `submissions` table, so the server adds the column
on first use after deploy if it is missing:

```
ALTER TABLE submissions ADD COLUMN street_address TEXT;
```

That statement is safe to run once by hand in the D1 console on
**ghost-town-photos** before deploy if you want the column in place first. Do
not run it a second time by hand after the server has already added the column
(SQLite will say the column exists). Existing rows are left as they are; older
photos have a blank address until someone fills it in on a new upload.

The `view` column (`interior` or `exterior`) is added the same way:

```
ALTER TABLE submissions ADD COLUMN view TEXT DEFAULT 'exterior';
UPDATE submissions SET view = 'exterior' WHERE view IS NULL OR view = '';
```

Existing photos are treated as exterior. Interior photos are the inside
scrapbook; they do not open a rendering request when approved.


## Admin and queue API (all behind Access)

| Path | Who |
|---|---|
| `GET /admin/api/submissions` (filter, search, sort, paging) | administrator |
| `POST /admin/api/decide` | administrator |
| `GET /admin/api/renderings`, `GET /admin/api/rendering/<id>` | administrator or service token |
| `POST /admin/api/rendering/<id>/result` (multipart) | administrator or service token |
| `POST /admin/api/rendering/<id>/review` (accept, reject, improve) | administrator |
| `GET /admin/api/image/<id>`, `GET /admin/api/rendering/<id>/image/before\|after` | administrator or service token |

## Costs at a glance

| Item | Cost | Card needed? |
|---|---|---|
| Pages Functions (Workers free: 100,000 requests/day) | $0 | No |
| D1 (5 GB, 5M reads/day, 100k writes/day free) | $0 | No |
| Turnstile | $0 | No |
| Workers KV (1 GB free; default for photos) | $0 | No |
| R2 (optional later; 10 GB free, then $0.015/GB-month) | $0 at this size | **Yes, to turn it on** |
| Zero Trust Access (Free plan, 50 users), including the service token | $0 | **Yes, at first setup** |
| Google OAuth client | $0 | No |

## Local test

```
npx vite build --base=/
npx wrangler pages dev dist --d1 DB --kv PHOTOS_KV \
  --binding TURNSTILE_SITEKEY=1x00000000000000000000AA \
  --binding TURNSTILE_SECRET=1x0000000000000000000000000000000AA \
  --binding DEV_ADMIN_BYPASS=1 --persist-to .wrangler/state
```
(Those are Cloudflare's public always-pass Turnstile test keys. To try R2
instead, replace `--kv PHOTOS_KV` with `--r2 PHOTOS`.)
