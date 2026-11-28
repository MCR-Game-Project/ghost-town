# Photo uploads: Cloudflare setup (for Website Manager)

Branch `preview/photo-upload`. Nothing here is created yet. The code runs as
Cloudflare Pages Functions in `functions/` (shared code in `server/` and
`src/exif-strip.js`) on the existing Pages project **ghost-town**.

## What it does

- `/contribute.html`: public upload form (terms checkbox, credit by name or
  anonymous, email, building + year/era + note per photo, Turnstile bot check).
  Every photo is converted in the browser to a JPEG under 250 KB (about 1600
  pixels on the long side) before it is sent. The server accepts only those JPEGs.
- `/admin/`: review page (approve, approve with note, deny with reason).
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
   - Public hostnames (paths):
     - `bushnell.il.ustadt.com` path `admin`
     - `ghost-town-cbu.pages.dev` path `admin`
     - `*.ghost-town-cbu.pages.dev` path `admin` (covers preview and deploy aliases)
   - Login methods: Google only. Session: 24 hours.
   - Policy **Admins**: Action Allow, Include > Emails = Mark's email (set later).
   - Copy the application's **AUD tag**.
4. Pages variables:
   - `ACCESS_TEAM_DOMAIN` = `<team>.cloudflareaccess.com`
   - `ACCESS_AUD` = the AUD tag
   - `ADMIN_EMAILS` = the same email or emails as the policy, comma-separated.
     The code checks this list too, and it refuses everyone when the list is empty.

The admin API checks the Access token itself: the signature, the AUD, the
issuer, the expiry, and the email. Even if an Access path is missed, the data
stays locked.

## 5. Other variables

- `TOWN` (optional) = `bushnell-il`. This is the default.
- **Never** set `DEV_ADMIN_BYPASS` or `DEV_SKIP_TURNSTILE` on Cloudflare. They
  are for local testing only.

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

## Costs at a glance

| Item | Cost | Card needed? |
|---|---|---|
| Pages Functions (Workers free: 100,000 requests/day) | $0 | No |
| D1 (5 GB, 5M reads/day, 100k writes/day free) | $0 | No |
| Turnstile | $0 | No |
| Workers KV (1 GB free; default for photos) | $0 | No |
| R2 (optional later; 10 GB free, then $0.015/GB-month) | $0 at this size | **Yes, to turn it on** |
| Zero Trust Access (Free plan, 50 users) | $0 | **Yes, at first setup** |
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
