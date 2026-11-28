// The public walk is at bushnell.il.ustadt.com, which is a DNS-only CNAME
// (a two-level subdomain cannot use the free certificate when proxied).
// Cloudflare Access therefore cannot wrap that host. Admin pages and the
// admin API live at https://ghost-town-cbu.pages.dev/admin, which Access does
// wrap. Any /admin request on another host is sent there. Local development
// and *.pages.dev are left alone.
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

// Returns the absolute pages.dev URL to redirect to, or null to leave the
// request on this host. Path and query are kept. The hash is not sent in a 302.
export function adminRedirectLocation(url) {
  const parsed = url instanceof URL ? url : new URL(url);
  if (isLocalAdminHost(parsed.hostname) || isPagesDevHost(parsed.hostname)) return null;
  return `${ADMIN_PAGES_ORIGIN}${parsed.pathname}${parsed.search}`;
}

export function adminPageUrl(path = "/admin/") {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${ADMIN_PAGES_ORIGIN}${suffix}`;
}
