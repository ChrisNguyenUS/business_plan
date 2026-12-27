import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { locales, defaultLocale } from '@/lib/i18n/config';
import { N400_LANG_COOKIE, N400_LANG_COOKIE_MAX_AGE, isN400Lang } from '@/lib/n400/i18n/config';
import {
  ATTRIB_COOKIE,
  ATTRIB_COOKIE_MAX_AGE,
  buildTouch,
  hasAttributionSignal,
  mergeAttributionCookie,
} from '@/lib/n400/growth/attribution';
import { EB3_PATH, isEb3Host } from '@/lib/seo/eb3-host';
import { SITE_URL } from '@/lib/seo/site';
import { anonN400Destination, loginLangSwitch } from '@/lib/n400/public/anon-redirect';

const SKIP_PREFIXES = ['/_next', '/api', '/images', '/n400-audio'];
// /sw-n400.js must never be redirected: the browser rejects a service worker
// script that sits behind a redirect, so the N400 audio cache never installs.
const SKIP_EXACT = ['/favicon.ico', '/robots.txt', '/sitemap.xml', '/llms.txt', '/sw-n400.js'];
const ADMIN_RE = /^\/[a-z]{2}\/admin(\/|$)/;
const PORTAL_RE = /^\/[a-z]{2}\/portal(\/|$)/;
// N400 app lives at /n400ready — no locale segment (language is cookie-based).
const N400_RE = /^\/n400ready(\/|$)/;
// Auth pages inside /n400ready that must be accessible without a session.
const N400_PUBLIC_RE = /^\/n400ready\/login(\/|$)/;
// Routes that signed-in users can hit before completing onboarding. /onboarding
// itself would loop without this exemption; /setup is the Profile edit-address
// form; /help is informational and can render without a profile row.
// /reset-password runs on a recovery session and must never be diverted into
// onboarding — the user has to finish setting the new password first.
const N400_NO_PROFILE_GATE_RE = /^\/n400ready\/(onboarding|setup|help|login|reset-password)(\/|$)/;
// Old bookmarked URLs from the /{locale}/n400app era.
const N400_LEGACY_RE = /^\/(?:en|vi)\/n400app(\/.*)?$/;

// Growth attribution: stamp/refresh the first-party touch cookie whenever a
// request carries UTM/click-id params, or on the very first visit (organic —
// captures referrer + landing page). Redirect responses are skipped: Next
// preserves the query string, so the follow-up request captures instead.
function captureAttribution(request: NextRequest, response: NextResponse): NextResponse {
  const url = request.nextUrl;
  const existingRaw = request.cookies.get(ATTRIB_COOKIE)?.value;
  const signal = hasAttributionSignal(url);
  if (existingRaw && !signal) return response;

  const touch = buildTouch(url, request.headers.get('referer'));
  const merged = mergeAttributionCookie(existingRaw, touch);
  response.cookies.set(ATTRIB_COOKIE, JSON.stringify(merged), {
    path: '/',
    maxAge: ATTRIB_COOKIE_MAX_AGE,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
  return response;
}

// eb3.mannaos.com/vi (and /en) shows the EB-3 page without changing the address;
// any other page belongs to the main site. Temporary redirects on purpose:
// browsers remember permanent ones, and the subdomain may get more pages.
function eb3HostResponse(request: NextRequest, host: string): NextResponse {
  const { pathname, search } = request.nextUrl;
  // nextUrl can carry the server's own name instead of the one the visitor typed.
  const toPage = (path: string) => NextResponse.redirect(`${request.nextUrl.protocol}//${host}${path}${search}`);

  if (pathname === '/') return toPage('/vi');
  const locale = locales.find((l) => pathname === `/${l}` || pathname === `/${l}${EB3_PATH}`);
  if (!locale) return NextResponse.redirect(`${SITE_URL}${pathname}${search}`);
  if (pathname !== `/${locale}`) return toPage(`/${locale}`);

  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${EB3_PATH}`;
  return captureAttribution(request, NextResponse.rewrite(url));
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    SKIP_PREFIXES.some((p) => pathname.startsWith(p)) ||
    SKIP_EXACT.includes(pathname)
  ) {
    return NextResponse.next();
  }

  const host = request.headers.get('host');
  if (host && isEb3Host(host)) return eb3HostResponse(request, host);

  // ── N400 URL canonicalization ──
  // Legacy /{en|vi}/n400app/* bookmarks → /n400ready/* (permanent).
  const legacyMatch = pathname.match(N400_LEGACY_RE);
  if (legacyMatch) {
    const url = request.nextUrl.clone();
    url.pathname = `/n400ready${legacyMatch[1] ?? ''}`;
    return NextResponse.redirect(url, 308);
  }
  // /N400Ready (any casing) → /n400ready, preserving the rest of the path.
  const firstSegment = pathname.split('/')[1];
  if (firstSegment && firstSegment !== 'n400ready' && firstSegment.toLowerCase() === 'n400ready') {
    const url = request.nextUrl.clone();
    url.pathname = pathname.replace(firstSegment, 'n400ready');
    return NextResponse.redirect(url, 308);
  }

  // ── Step 1: i18n — redirect to locale-prefixed path if missing ──
  const pathnameHasLocale = locales.some(
    (locale) => pathname.startsWith(`/${locale}/`) || pathname === `/${locale}`
  );

  if (!pathnameHasLocale && !N400_RE.test(pathname)) {
    const acceptLanguage = request.headers.get('accept-language') || '';
    const preferredLocale = acceptLanguage.toLowerCase().includes('vi') ? 'vi' : defaultLocale;
    const cookieLocale = request.cookies.get('NEXT_LOCALE')?.value;
    const locale =
      cookieLocale && locales.includes(cookieLocale as (typeof locales)[number])
        ? cookieLocale
        : preferredLocale;
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}${pathname}`;
    return NextResponse.redirect(url);
  }

  // ── Step 2: Auth guard — /admin, /portal, /n400app need protection ──
  const isAdminPath = ADMIN_RE.test(pathname);
  const isPortalPath = PORTAL_RE.test(pathname);
  const isN400Path = N400_RE.test(pathname);
  const isN400Public = N400_PUBLIC_RE.test(pathname);

  // N400 public pages (e.g. /n400app/login) skip auth entirely.
  if (isN400Public) {
    // Public pages link to /n400ready/login?lang=xx so the form opens in the
    // reader's language: store it in the app cookie and drop the param.
    const langSwitch = loginLangSwitch(pathname, request.nextUrl.searchParams);
    if (langSwitch) {
      const url = request.nextUrl.clone();
      url.search = langSwitch.search;
      const res = NextResponse.redirect(url);
      res.cookies.set(N400_LANG_COOKIE, langSwitch.lang, {
        path: '/',
        maxAge: N400_LANG_COOKIE_MAX_AGE,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
      });
      return res;
    }
    return captureAttribution(request, NextResponse.next());
  }

  if (!isAdminPath && !isPortalPath && !isN400Path) {
    return captureAttribution(request, NextResponse.next());
  }

  const locale = pathname.split('/')[1];

  let supabaseResponse = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    if (isN400Path) {
      // The app root shows anonymous visitors (and crawlers) the public
      // landing page; deeper app paths still need a session.
      const to = anonN400Destination(
        pathname,
        request.cookies.get(N400_LANG_COOKIE)?.value,
        request.headers.get('accept-language') ?? ''
      );
      return NextResponse.redirect(new URL(to, request.url));
    }
    return NextResponse.redirect(new URL(`/${locale}/login`, request.url));
  }

  // The role and (on gated N400 pages) the N400 profile are independent reads:
  // run them together so a request waits for one round trip instead of two.
  const needsN400Profile = isN400Path && !N400_NO_PROFILE_GATE_RE.test(pathname);
  const [{ data: profile }, n400ProfileRes] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).single(),
    needsN400Profile
      ? supabase.from('n400_user_profile').select('user_id, ui_language').eq('user_id', user.id).maybeSingle()
      : null,
  ]);

  const role = profile?.role as string | undefined;

  // Admin paths: only allow 'admin' role
  if (isAdminPath && role !== 'admin') {
    return NextResponse.redirect(new URL(`/${locale}/login`, request.url));
  }

  // Portal paths: allow 'client' role; admins may also access portal
  if (isPortalPath && role !== 'client' && role !== 'admin') {
    return NextResponse.redirect(new URL(`/${locale}/login`, request.url));
  }

  // N400 paths: any signed-in user (client or admin). Anonymous already redirected above.
  if (isN400Path && role !== 'client' && role !== 'admin') {
    return NextResponse.redirect(new URL('/n400ready/login', request.url));
  }

  // N400 profile gate: no n400_user_profile row means onboarding never finished
  // (step 2's upsert is what creates it), so send the user to step 1.
  if (needsN400Profile) {
    const n400Profile = n400ProfileRes?.data;
    if (!n400Profile) {
      return NextResponse.redirect(new URL('/n400ready/onboarding', request.url));
    }
    // DB is the source of truth once chosen — heal the cookie (new device,
    // cleared cookies). Takes effect from the next request; the action that
    // changes language sets the cookie directly so in-app switches are instant.
    const dbLang = n400Profile.ui_language;
    if (isN400Lang(dbLang) && request.cookies.get(N400_LANG_COOKIE)?.value !== dbLang) {
      supabaseResponse.cookies.set(N400_LANG_COOKIE, dbLang, {
        path: '/',
        maxAge: N400_LANG_COOKIE_MAX_AGE,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
      });
    }
  }

  supabaseResponse.headers.set('x-user-role', role ?? '');
  return captureAttribution(request, supabaseResponse);
}

export const config = {
  matcher: ['/((?!_next|api|images|downloads|n400-audio|favicon.ico|icon.png|apple-icon.png|robots.txt|sitemap.xml|llms.txt|sw-n400.js).*)'],
};
