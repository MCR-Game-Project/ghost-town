// Where the admin lives:
//   https://admin.ustadt.com/admin/   password sign-in (one-level subdomain, so
//                                     the free Universal SSL certificate covers it)
//   https://ghost-town-cbu.pages.dev/admin/   Cloudflare Access with Google, kept as a fallback
// The public walk is at bushnell.il.ustadt.com. Any /admin request on that host
// (or any other public host) is sent to admin.ustadt.com. Local development and
// *.pages.dev are left alone.
export const ADMIN_SIGNIN_HOST = "admin.ustadt.com";
export const ADMIN_SIGNIN_ORIGIN = `https://${ADMIN_SIGNIN_HOST}`;
export const ADMIN_PAGES_HOST = "ghost-town-cbu.pages.dev";
export const ADMIN_PAGES_ORIGIN = `https://${ADMIN_PAGES_HOST}`;

export function isLocalAdminHost(host) {
  const h = String(host || "")
    .toLowerCase()
    .replace(/^\s*\[([^\]]+)\]\s*$/, "$1");
  return h === "localhost" || h.endsWith(".localhost") || h === "127.0.0.1" || h === "::1" || h === "0.0.0.0";
}

export function isPagesDevHost(host) {
  const h = String(host || "").toLowerCase();
  return h === "pages.dev" || h.endsWith(".pages.dev");
}

export function isAdminSignInHost(host) {
  return String(host || "").toLowerCase() === ADMIN_SIGNIN_HOST;
}

// Returns the absolute admin.ustadt.com URL to redirect to, or null to leave the
// request on this host. Path and query are kept. The hash is not sent in a 302.
export function adminRedirectLocation(url) {
  const parsed = url instanceof URL ? url : new URL(url);
  if (isLocalAdminHost(parsed.hostname) || isPagesDevHost(parsed.hostname) || isAdminSignInHost(parsed.hostname)) return null;
  return `${ADMIN_SIGNIN_ORIGIN}${parsed.pathname}${parsed.search}`;
}

export function adminPageUrl(path = "/admin/") {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${ADMIN_SIGNIN_ORIGIN}${suffix}`;
}
