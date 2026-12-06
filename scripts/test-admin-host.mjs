// node scripts/test-admin-host.mjs   (npm run test:admin-host)
import { adminRedirectLocation, adminPageUrl, ADMIN_PAGES_ORIGIN, ADMIN_SIGNIN_ORIGIN, isLocalAdminHost, isPagesDevHost, isAdminSignInHost } from "../server/admin-host.js";
import { onRequest } from "../functions/admin/_middleware.js";
import { queueSettings, DEFAULT_OURTOWN_URL } from "./queue-settings.mjs";
import { mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let fail = 0;
const check = (ok, msg) => {
  if (!ok) fail += 1;
  console.log(ok ? "PASS" : "FAIL", msg);
};

const stay = (url) => check(adminRedirectLocation(url) === null, `stays on this host: ${url}`);
const goes = (url, want) => {
  const got = adminRedirectLocation(url);
  check(got === want, `redirect ${url} -> ${want}${got === want ? "" : ` (got ${got})`}`);
};

stay("http://localhost:8788/admin/");
stay("http://localhost/admin/renderings.html?status=ready");
stay("http://127.0.0.1:8788/admin/api/submissions");
stay("http://[::1]:8788/admin/");
stay("http://dev.localhost/admin/");
stay("https://ghost-town-cbu.pages.dev/admin/");
stay("https://ghost-town-cbu.pages.dev/admin/renderings.html?status=ready");
stay("https://abc123.ghost-town-cbu.pages.dev/admin/api/renderings");
stay("https://preview.pages.dev/admin/");

stay("https://admin.ustadt.com/admin/");
stay("https://admin.ustadt.com/admin/api/submissions?status=pending");
goes(
  "https://bushnell.il.ustadt.com/admin",
  `${ADMIN_SIGNIN_ORIGIN}/admin`,
);
goes(
  "https://bushnell.il.ustadt.com/admin/",
  `${ADMIN_SIGNIN_ORIGIN}/admin/`,
);
goes(
  "https://bushnell.il.ustadt.com/admin/renderings.html?status=ready&id=1",
  `${ADMIN_SIGNIN_ORIGIN}/admin/renderings.html?status=ready&id=1`,
);
goes(
  "https://bushnell.il.ustadt.com/admin/api/submissions?q=bank",
  `${ADMIN_SIGNIN_ORIGIN}/admin/api/submissions?q=bank`,
);
goes("http://ustadt.com/admin/", `${ADMIN_SIGNIN_ORIGIN}/admin/`);
goes("https://example.com/admin/api/rendering/x/result", `${ADMIN_SIGNIN_ORIGIN}/admin/api/rendering/x/result`);

check(adminPageUrl("/admin/") === "https://admin.ustadt.com/admin/", "adminPageUrl is the admin.ustadt.com admin");
check(adminPageUrl("admin/renderings.html") === "https://admin.ustadt.com/admin/renderings.html", "adminPageUrl accepts a relative path");
check(isLocalAdminHost("127.0.0.1") && isPagesDevHost("ghost-town-cbu.pages.dev") && isAdminSignInHost("Admin.Ustadt.com") && !isAdminSignInHost("bushnell.il.ustadt.com"), "host helpers agree");
check(ADMIN_PAGES_ORIGIN === "https://ghost-town-cbu.pages.dev", "the pages.dev fallback origin is unchanged");

async function middleware(url, env = { DEV_ADMIN_BYPASS: "1" }) {
  let nextCalled = false;
  const response = await onRequest({
    env,
    request: new Request(url),
    next: async () => {
      nextCalled = true;
      return new Response("ok");
    },
  });
  return { response, nextCalled };
}

const bounced = await middleware("https://bushnell.il.ustadt.com/admin/renderings.html?status=ready");
check(bounced.response.status === 302 && bounced.nextCalled === false, "middleware returns 302 and does not fall through");
check(
  bounced.response.headers.get("location") === `${ADMIN_SIGNIN_ORIGIN}/admin/renderings.html?status=ready`,
  "middleware Location keeps the path and query",
);

const local = await middleware("http://127.0.0.1:8788/admin/");
check(local.response.status === 200 && local.nextCalled && (await local.response.text()) === "ok", "middleware leaves localhost alone");

const pages = await middleware("https://ghost-town-cbu.pages.dev/admin/api/submissions");
check(pages.response.status === 200 && pages.nextCalled, "middleware leaves pages.dev alone");

// Queue settings: default URL, env overrides, and token files (never the real ones).
check(queueSettings({}).url === DEFAULT_OURTOWN_URL && DEFAULT_OURTOWN_URL === "https://ghost-town-cbu.pages.dev", "queue default URL is the pages.dev host");
check(queueSettings({ OURTOWN_URL: "https://example.com/" }).url === "https://example.com", "OURTOWN_URL overrides the default and drops a trailing slash");

const dir = join(tmpdir(), `ourtown-secrets-test-${process.pid}`);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "ourtown-access-client-id.txt"), " file-id.access \n");
writeFileSync(join(dir, "ourtown-access-client-secret.txt"), "file-secret\n");
const fromFiles = queueSettings({ OURTOWN_SECRETS_DIR: dir });
check(fromFiles.clientId === "file-id.access" && fromFiles.clientSecret === "file-secret", "reads the token from the secret files when env vars are unset");
const fromEnv = queueSettings({
  OURTOWN_SECRETS_DIR: dir,
  CF_ACCESS_CLIENT_ID: "env-id.access",
  CF_ACCESS_CLIENT_SECRET: "env-secret",
});
check(fromEnv.clientId === "env-id.access" && fromEnv.clientSecret === "env-secret", "environment variables take precedence over the secret files");
const missing = queueSettings({ OURTOWN_SECRETS_DIR: join(dir, "no-such-dir") });
check(missing.clientId === "" && missing.clientSecret === "", "missing secret files are treated as empty, not an error");
rmSync(dir, { recursive: true, force: true });

// Public pages must not use a same-origin /admin link, which would land on the
// custom domain. Any admin URL on those pages should be the pages.dev origin.
for (const file of ["index.html", "contribute.html", "src/main.js", "src/contribute.js"]) {
  const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  const hrefs = [...text.matchAll(/\b(?:href|to)\s*=\s*["']([^"']*admin[^"']*)["']/gi)].map((m) => m[1]);
  const literal = [...text.matchAll(/["'](\/admin(?:\/[^"']*)?)["']/g)].map((m) => m[1]);
  const bad = [...hrefs, ...literal].filter((u) => !u.startsWith(ADMIN_PAGES_ORIGIN) && !u.startsWith("http"));
  check(bad.length === 0, `${file} has no same-origin /admin links${bad.length ? ` (${bad.join(", ")})` : ""}`);
}

process.exit(fail ? 1 : 0);
