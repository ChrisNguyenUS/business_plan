// eb3.mannaos.com is a short address for the EB-3 page (owner, 2026-12-27). It
// runs beside the long one: canonical, hreflang and sitemap keep naming
// www.mannaos.com, so search engines still count one page. proxy.ts serves it.
import { SITE_URL } from "./site";

export const EB3_PATH = "/services/immigration/eb3";

const EB3_PAGE_RE = /^\/(vi|en)\/services\/immigration\/eb3(?=$|[?#])/;

/** True for eb3.mannaos.com, and for eb3.localhost when testing. */
export function isEb3Host(host: string | null | undefined): boolean {
  return host?.startsWith("eb3.") ?? false;
}

/** Where a site link must point when the page is open on the subdomain. */
export function hrefOnEb3Host(href: string): string {
  if (EB3_PAGE_RE.test(href)) return href.replace(EB3_PAGE_RE, "/$1");
  return href.startsWith("/") ? `${SITE_URL}${href}` : href;
}

/** The page behind the address bar: "/vi" on the subdomain is the EB-3 page. */
export function sitePathname(pathname: string, host: string | null): string {
  return isEb3Host(host) && /^\/(vi|en)$/.test(pathname) ? `${pathname}${EB3_PATH}` : pathname;
}
