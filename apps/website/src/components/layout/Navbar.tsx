"use client";

import { useEffect, useState } from "react";
import Link from "@/components/layout/SiteLink";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Menu, X, ChevronDown, ChevronRight, Search, LogIn, LogOut, Shield, LayoutDashboard } from "lucide-react";
import type { Dictionary } from "@/lib/i18n/get-dictionary";
import type { Locale } from "@/lib/i18n/config";
import { EB3_PATH, sitePathname } from "@/lib/seo/eb3-host";
import { getAlternateLocaleHref } from "@/lib/i18n/navigation";
import type { PostSlugAlternates } from "@/lib/blog/post-locale";
import { useAuth } from "@/components/providers/AuthProvider";
import { serviceCategories } from "@/lib/services/categories";

interface NavbarProps {
  dictionary: Dictionary;
  locale: Locale;
  postSlugs?: PostSlugAlternates;
}

export default function Navbar({ dictionary, locale, postSlugs }: NavbarProps) {
  // On eb3.mannaos.com the browser says "/vi" for the page prerendered at its long path.
  const pathname = sitePathname(usePathname(), typeof window === "undefined" ? null : window.location.host);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const { user, profile, loading, signOut } = useAuth();

  // Escape closes the mobile menu; so does opening the floating contact menu.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    const onContactOpen = () => setMobileOpen(false);
    document.addEventListener("keydown", onKey);
    window.addEventListener("manna:contact-open", onContactOpen);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("manna:contact-open", onContactOpen);
    };
  }, [mobileOpen]);

  const toggleMobile = () => {
    if (!mobileOpen) window.dispatchEvent(new Event("manna:nav-open"));
    setMobileOpen(!mobileOpen);
  };

  const alternateHref = getAlternateLocaleHref(pathname, locale, postSlugs);
  const altLabel = locale === "en" ? "VI" : "EN";
  const isAdmin = profile?.role === "admin";

  // The EB-3 landing page has its own menu: its sections, and one action.
  const eb3 = pathname === `/${locale}${EB3_PATH}` ? dictionary.eb3.nav : null;
  const cta = eb3 ? { label: eb3.cta, href: "#eb3-check" } : { label: dictionary.nav_book, href: `/${locale}/contact` };

  const navLinks: { label: string; href: string; hasDropdown?: boolean; tools?: boolean }[] = eb3 ? [
    { label: dictionary.nav_home, href: `/${locale}` },
    { label: eb3.jobs, href: "#eb3-jobs" },
    { label: eb3.process, href: "#eb3-process" },
    { label: dictionary.nav_about, href: `/${locale}/about` },
    { label: dictionary.nav_contact, href: `/${locale}/contact` },
  ] : [
    { label: dictionary.nav_home, href: `/${locale}` },
    { label: dictionary.nav_services, href: `/${locale}/services`, hasDropdown: true },
    { label: dictionary.nav_about, href: `/${locale}/about` },
    { label: "Blog", href: `/${locale}/blog` },
    { label: dictionary.nav_contact, href: `/${locale}/contact` },
    { label: locale === "vi" ? "Công cụ" : "Tools", href: "#tools", tools: true },
    // Guests land on the public N400 Ready page; signed-in users go straight into the app.
    { label: "N400 Ready", href: "/n400ready" },
  ];

  const serviceLinks = serviceCategories(dictionary, locale).map((c) => ({ label: c.navLabel, href: c.href }));

  // Tool cards in the "Tools" menu (spec 2026-12-01 §8.5). Add a card only once its tool is live.
  const toolLinks = [
    {
      label: "Visa Bulletin",
      desc: locale === "vi" ? "Ngày ưu tiên hằng tháng" : "Monthly priority dates",
      href: `/${locale}/visa-bulletin`,
      img: "/images/tools/visa-bulletin.webp",
    },
    {
      label: locale === "vi" ? "Thời gian xử lý DOL" : "DOL processing times",
      desc: locale === "vi" ? "PERM và PWD mất bao lâu?" : "How long PERM and PWD take",
      href: `/${locale}/dol-processing-times`,
      img: "/images/tools/case-processing-times.webp",
    },
    {
      label: "N400 Ready",
      desc: locale === "vi" ? "Luyện thi quốc tịch" : "Citizenship test practice",
      // Same destination the old top-level link had: the app (guests land on the public page).
      href: "/n400ready",
      img: "/images/tools/n400-ready.webp",
      // Its drawing is spread over the whole frame: show all of it (quiz card + statue).
      imgStyle: { width: "92%", marginLeft: "4%", marginTop: "6px" },
    },
  ];
  const toolsActive = pathname.startsWith(`/${locale}/visa-bulletin`) || pathname.startsWith(`/${locale}/dol-processing-times`);

  const isActive = (href: string) => {
    if (href === `/${locale}`) return pathname === `/${locale}`;
    // The N400 Ready link points at /n400ready, but its public pages live under /[locale]/n400ready.
    if (href === "/n400ready") return pathname.startsWith(`/${locale}/n400ready`);
    return pathname.startsWith(href);
  };

  return (
    <>
      <style>{`
        .nav-link {
          position: relative;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 4px 0;
          font-size: 0.9375rem;
          font-weight: 500;
          color: #1a1a1a;
          text-decoration: none;
          white-space: nowrap;
          transition: color 0.2s ease;
        }
        .nav-link:focus-visible {
          outline: 2px solid hsl(var(--primary));
          outline-offset: 4px;
          border-radius: 2px;
        }
        /* Underline grows with transform (GPU), not width (layout). */
        .nav-link::after {
          content: '';
          position: absolute;
          bottom: -2px;
          left: 0;
          width: 100%;
          height: 2px;
          background-color: hsl(var(--primary));
          border-radius: 1px;
          transform: scaleX(0);
          transform-origin: left;
          transition: transform 200ms var(--motion-easing);
        }
        .nav-link.active {
          color: hsl(var(--primary));
          font-weight: 600;
        }
        .nav-link.active::after {
          transform: scaleX(1);
        }
        /* Scales out of its trigger; also opens on keyboard focus. */
        .services-dropdown {
          position: absolute;
          top: calc(100% + 12px);
          left: 50%;
          min-width: 220px;
          background: white;
          border-radius: 12px;
          box-shadow: 0 8px 32px rgba(0,0,0,0.12);
          border: 1px solid rgba(0,0,0,0.06);
          padding: 8px;
          opacity: 0;
          visibility: hidden;
          transform: translateX(-50%) translateY(-4px) scale(0.97);
          transform-origin: top center;
          transition: opacity 150ms ease-out, transform 150ms var(--motion-easing), visibility 150ms;
          z-index: 100;
        }
        /* Bridges the 12px gap so the pointer can travel from link to menu. */
        .services-dropdown::before {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          top: -12px;
          height: 12px;
        }
        .services-parent:focus-within .services-dropdown {
          opacity: 1;
          visibility: visible;
          transform: translateX(-50%) translateY(0) scale(1);
        }
        .dropdown-link {
          display: block;
          padding: 10px 14px;
          font-size: 0.875rem;
          color: #333;
          border-radius: 8px;
          transition: background 0.15s ease, color 0.15s ease;
          text-decoration: none;
        }
        /* Centred under "Tools", like the Services menu; one row, one card per tool. */
        .tools-dropdown {
          display: grid;
          grid-template-columns: repeat(3, 220px);
          gap: 10px;
          padding: 10px;
          border-radius: 18px;
        }
        .tool-card {
          display: flex;
          flex-direction: column;
          border-radius: 14px;
          border: 1px solid hsl(var(--border));
          background: white;
          overflow: hidden;
          text-decoration: none;
          transition: border-color 0.15s ease;
        }
        .tool-card:focus-visible {
          outline: 2px solid hsl(var(--primary));
          outline-offset: 2px;
        }
        .tool-card-img {
          position: relative;
          display: block;
          height: 96px;
          overflow: hidden;
        }
        /* Zoom into the top of the drawing so the frame reads at card size. */
        .tool-card-img img {
          width: 170%;
          max-width: none;
          margin-left: -35%;
          margin-top: 2px;
          height: auto;
          display: block;
          transition: transform 200ms var(--motion-easing);
        }
        /* The drawing fades into the card body, cut off like a window. */
        .tool-card-img::after {
          content: '';
          position: absolute;
          inset: auto 0 0 0;
          height: 32px;
          background: linear-gradient(to bottom, rgba(255,255,255,0), white);
        }
        .tool-card-body {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 4px 14px 14px;
        }
        .tool-card-title {
          display: block;
          font-size: 0.9375rem;
          font-weight: 600;
          color: #1a1a1a;
        }
        .tool-card-desc {
          display: block;
          font-size: 0.8125rem;
          color: hsl(var(--muted-foreground));
        }
        .dropdown-link:focus-visible {
          outline: 2px solid hsl(var(--primary));
          outline-offset: -2px;
        }
        .lang-toggle {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          background: hsl(var(--primary));
          color: white;
          font-size: 0.75rem;
          font-weight: 700;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          text-decoration: none;
          transition: background 0.2s ease, transform 160ms ease-out;
          flex-shrink: 0;
          letter-spacing: 0.03em;
        }
        .search-btn {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: none;
          background: transparent;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          color: #555;
          transition: background 0.2s ease, color 0.2s ease, transform 160ms ease-out;
        }
        .btn-client-login {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 0 18px;
          height: 38px;
          border-radius: 999px;
          border: 1.5px solid #d0d5dd;
          background: white;
          color: #333;
          font-size: 0.875rem;
          font-weight: 500;
          cursor: pointer;
          text-decoration: none;
          transition: border-color 0.2s ease, color 0.2s ease, background 0.2s ease, transform 160ms ease-out;
          white-space: nowrap;
        }
        /* Icon-only button: square padding instead of the label's. */
        .btn-compact { padding: 0 11px; }
        .btn-book-now {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 0 22px;
          height: 38px;
          border-radius: 999px;
          border: none;
          background: hsl(var(--primary));
          color: white;
          font-size: 0.875rem;
          font-weight: 600;
          cursor: pointer;
          text-decoration: none;
          transition: background 0.2s ease, box-shadow 0.2s ease, transform 160ms ease-out;
          white-space: nowrap;
        }
        /* Press feedback: the button visibly reacts to the tap/click. */
        .lang-toggle:active,
        .search-btn:active,
        .btn-client-login:active,
        .btn-book-now:active {
          transform: scale(0.97);
        }
        /* Mobile nav-link style */
        .mobile-nav-link {
          display: block;
          padding: 12px 16px;
          font-size: 0.9375rem;
          font-weight: 500;
          color: #1a1a1a;
          border-radius: 10px;
          text-decoration: none;
          transition: background 0.15s ease, color 0.15s ease;
        }
        .mobile-nav-link.active {
          background: hsl(170, 30%, 96%);
          color: hsl(var(--primary));
        }
        /* Mobile menu slides in when opened; @starting-style is the "from" state. */
        .mobile-menu {
          opacity: 1;
          transform: translateY(0);
          transition: opacity 200ms ease-out, transform 200ms var(--motion-easing);
        }
        @starting-style {
          .mobile-menu {
            opacity: 0;
            transform: translateY(-8px);
          }
        }
        /* Hover only on real pointers: on touch, a tap would leave hover stuck. */
        @media (hover: hover) and (pointer: fine) {
          .nav-link:hover {
            color: hsl(var(--primary));
          }
          .nav-link:hover::after {
            transform: scaleX(1);
          }
          .services-parent:hover .services-dropdown {
            opacity: 1;
            visibility: visible;
            transform: translateX(-50%) translateY(0) scale(1);
          }
          .dropdown-link:hover {
            background: hsl(170, 30%, 96%);
            color: hsl(var(--primary));
          }
          .tool-card:hover {
            border-color: hsl(var(--primary) / 0.5);
          }
          .tool-card:hover .tool-card-img img {
            transform: translateY(-3px);
          }
          .lang-toggle:hover {
            background: hsl(174, 54%, 28%);
          }
          .search-btn:hover {
            background: hsl(170, 30%, 96%);
            color: hsl(var(--primary));
          }
          .btn-client-login:hover {
            border-color: hsl(var(--primary));
            color: hsl(var(--primary));
            background: hsl(170, 30%, 96%);
          }
          .btn-book-now:hover {
            background: hsl(174, 54%, 28%);
            box-shadow: 0 4px 12px hsl(var(--primary) / 0.35);
          }
          .mobile-nav-link:hover {
            background: hsl(170, 30%, 96%);
            color: hsl(var(--primary));
          }
        }
      `}</style>

      <nav className="fixed top-0 left-0 right-0 z-50 bg-white/95 backdrop-blur-md"
        style={{ borderBottom: '1px solid rgba(0,0,0,0.07)', boxShadow: '0 1px 8px rgba(0,0,0,0.06)' }}>
        <div style={{ maxWidth: '1280px', margin: '0 auto', padding: '0 24px' }}>
          <div className="flex items-center justify-between" style={{ height: '64px', gap: '24px' }}>

            {/* Logo */}
            <Link href={`/${locale}`} style={{ display: 'flex', alignItems: 'center', gap: '10px', textDecoration: 'none', flexShrink: 0 }}>
              <Image
                src="/images/logo-official.png"
                alt="Manna One Solution"
                width={36}
                height={36}
                style={{ borderRadius: '8px' }}
              />
              {/* Wordmark from xl; between lg and xl the bar has no room for it (logo mark only). */}
              <span className="inline lg:hidden xl:inline" style={{ fontSize: '1.125rem', fontWeight: 700, color: '#1a1a1a', whiteSpace: 'nowrap' }}>
                Manna One <span style={{ color: 'hsl(var(--primary))' }}>Solution</span>
              </span>
            </Link>

            {/* Desktop Nav Links */}
            <div className="hidden lg:flex items-center gap-5 xl:gap-6 2xl:gap-7">
              {navLinks.map((link) => (
                <div key={link.href} className="services-parent" style={{ position: 'relative' }}>
                  {link.tools ? (
                    <>
                      <button type="button" className={`nav-link ${toolsActive ? 'active' : ''}`} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }} aria-haspopup="true">
                        {link.label}
                        <ChevronDown style={{ width: '14px', height: '14px', opacity: 0.6, flexShrink: 0 }} />
                      </button>
                      <div className="services-dropdown tools-dropdown">
                        {toolLinks.map((t) => (
                          <Link key={t.href} href={t.href} className="tool-card">
                            <span className="tool-card-img">
                              <Image src={t.img} alt="" width={480} height={210} style={"imgStyle" in t ? t.imgStyle : undefined} />
                            </span>
                            <span className="tool-card-body">
                              <span>
                                <span className="tool-card-title">{t.label}</span>
                                <span className="tool-card-desc">{t.desc}</span>
                              </span>
                              <ChevronRight style={{ width: '16px', height: '16px', color: '#888', flexShrink: 0 }} />
                            </span>
                          </Link>
                        ))}
                      </div>
                    </>
                  ) : link.hasDropdown ? (
                    <>
                      <Link
                        href={link.href}
                        className={`nav-link ${isActive(link.href) ? 'active' : ''}`}
                      >
                        {link.label}
                        <ChevronDown style={{ width: '14px', height: '14px', opacity: 0.6, flexShrink: 0 }} />
                      </Link>
                      <div className="services-dropdown">
                        {serviceLinks.map((sl) => (
                          <Link key={sl.href} href={sl.href} className="dropdown-link">
                            {sl.label}
                          </Link>
                        ))}
                      </div>
                    </>
                  ) : (
                    <Link
                      href={link.href}
                      className={`nav-link ${isActive(link.href) ? 'active' : ''}`}
                    >
                      {link.label}
                    </Link>
                  )}
                </div>
              ))}
            </div>

            {/* Right Side */}
            <div className="hidden lg:flex" style={{ alignItems: 'center', gap: '10px', flexShrink: 0 }}>
              {/* Language Toggle */}
              <Link href={alternateHref} className="lang-toggle" hrefLang={locale === "en" ? "vi" : "en"} aria-label={locale === "en" ? "Tiếng Việt" : "English"}>
                {altLabel}
              </Link>

              {/* Search: not wired to anything yet, and the bar has no room for it. Kept for when search exists. */}
              <span className="hidden">
                <button className="search-btn" aria-label={locale === "vi" ? "Tìm kiếm" : "Search"}>
                  <Search style={{ width: '17px', height: '17px' }} />
                </button>
              </span>

              {loading ? (
                <div style={{ width: '100px', height: '38px' }} />
              ) : user ? (
                <>
                  {/* My Portal */}
                  {/* Icon only (name on hover) so the signed-in bar never overflows */}
                  <Link href={`/${locale}/portal`} className="btn-client-login btn-compact" aria-label={locale === "vi" ? "Cổng KH" : "My Portal"} title={locale === "vi" ? "Cổng KH" : "My Portal"}>
                    <LayoutDashboard style={{ width: '15px', height: '15px' }} />
                    <span className="sr-only">{locale === "vi" ? "Cổng KH" : "My Portal"}</span>
                  </Link>

                  {/* Admin - only for admins */}
                  {isAdmin && (
                    <Link href={`/${locale}/admin`} className="btn-client-login btn-compact" aria-label="Admin" title="Admin" style={{ borderColor: 'hsl(var(--primary))', color: 'hsl(var(--primary))' }}>
                      <Shield style={{ width: '15px', height: '15px' }} />
                      <span className="sr-only">Admin</span>
                    </Link>
                  )}

                  {/* Sign Out */}
                  <button onClick={() => signOut()} className="btn-client-login" aria-label={locale === "vi" ? "Đăng xuất" : "Sign out"} style={{ border: 'none', background: 'transparent', color: '#999', padding: '0 12px' }}>
                    <LogOut style={{ width: '15px', height: '15px' }} />
                  </button>
                </>
              ) : (
                <>
                  {/* Client Login */}
                  <Link href={`/${locale}/login`} className="btn-client-login">
                    <LogIn style={{ width: '15px', height: '15px' }} />
                    {locale === "vi" ? "Đăng Nhập" : "Client Login"}
                  </Link>
                </>
              )}

              {/* Book Now */}
              <Link href={cta.href} className="btn-book-now">
                {cta.label}
              </Link>
            </div>

            {/* Mobile Hamburger */}
            <button
              className="lg:hidden transition-transform duration-150 ease-out active:scale-[0.97]"
              style={{ padding: '8px', borderRadius: '8px', border: 'none', background: 'transparent', cursor: 'pointer', color: '#333' }}
              onClick={toggleMobile}
              aria-expanded={mobileOpen}
              aria-label={locale === "vi" ? "Mở menu" : "Toggle menu"}
            >
              {mobileOpen ? <X style={{ width: '22px', height: '22px' }} /> : <Menu style={{ width: '22px', height: '22px' }} />}
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        {mobileOpen && (
          <div className="mobile-menu" style={{ borderTop: '1px solid rgba(0,0,0,0.07)', background: 'white' }}>
            <div style={{ maxWidth: '1280px', margin: '0 auto', padding: '12px 24px 20px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                {navLinks.map((link) => (
                  <div key={link.href}>
                    {link.tools ? (
                      <>
                        <button
                          onClick={() => setToolsOpen(!toolsOpen)}
                          className={`mobile-nav-link ${toolsActive ? 'active' : ''}`}
                          aria-expanded={toolsOpen}
                          style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: 'none', cursor: 'pointer', textAlign: 'left' }}
                        >
                          {link.label}
                          <ChevronDown style={{ width: '16px', height: '16px', transition: 'transform 0.2s', transform: toolsOpen ? 'rotate(180deg)' : 'rotate(0deg)' }} />
                        </button>
                        {toolsOpen && (
                          <div style={{ paddingLeft: '16px', marginTop: '2px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            {toolLinks.map((t) => (
                              <Link key={t.href} href={t.href} className="mobile-nav-link" onClick={() => setMobileOpen(false)}>
                                {t.label}
                                <span style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 400, color: 'hsl(var(--muted-foreground))' }}>{t.desc}</span>
                              </Link>
                            ))}
                          </div>
                        )}
                      </>
                    ) : link.hasDropdown ? (
                      <>
                        <button
                          onClick={() => setServicesOpen(!servicesOpen)}
                          className="mobile-nav-link"
                          style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left' }}
                        >
                          {link.label}
                          <ChevronDown style={{ width: '16px', height: '16px', transition: 'transform 0.2s', transform: servicesOpen ? 'rotate(180deg)' : 'rotate(0deg)' }} />
                        </button>
                        {servicesOpen && (
                          <div style={{ paddingLeft: '16px', marginTop: '2px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            {serviceLinks.map((sl) => (
                              <Link
                                key={sl.href}
                                href={sl.href}
                                className="mobile-nav-link"
                                onClick={() => setMobileOpen(false)}
                              >
                                {sl.label}
                              </Link>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <Link
                        href={link.href}
                        className={`mobile-nav-link ${isActive(link.href) ? 'active' : ''}`}
                        onClick={() => setMobileOpen(false)}
                      >
                        {link.label}
                      </Link>
                    )}
                  </div>
                ))}

                {/* Mobile Bottom Buttons */}
                <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid rgba(0,0,0,0.07)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Link href={alternateHref} className="lang-toggle" hrefLang={locale === "en" ? "vi" : "en"} aria-label={locale === "en" ? "Tiếng Việt" : "English"}>{altLabel}</Link>
                    {loading ? null : user ? (
                      <>
                        <Link href={`/${locale}/portal`} className="btn-client-login" onClick={() => setMobileOpen(false)} style={{ flex: 1, justifyContent: 'center' }}>
                          <LayoutDashboard style={{ width: '15px', height: '15px' }} />
                          {locale === "vi" ? "Cổng KH" : "My Portal"}
                        </Link>
                        <button onClick={() => { signOut(); setMobileOpen(false); }} className="btn-client-login" style={{ justifyContent: 'center' }}>
                          <LogOut style={{ width: '15px', height: '15px' }} />
                        </button>
                      </>
                    ) : (
                      <Link href={`/${locale}/login`} className="btn-client-login" onClick={() => setMobileOpen(false)} style={{ flex: 1, justifyContent: 'center' }}>
                        <LogIn style={{ width: '15px', height: '15px' }} />
                        {locale === "vi" ? "Đăng Nhập" : "Client Login"}
                      </Link>
                    )}
                  </div>
                  {isAdmin && user && (
                    <Link href={`/${locale}/admin`} className="btn-client-login" onClick={() => setMobileOpen(false)} style={{ justifyContent: 'center', borderColor: 'hsl(var(--primary))', color: 'hsl(var(--primary))' }}>
                      <Shield style={{ width: '15px', height: '15px' }} />
                      Admin Panel
                    </Link>
                  )}
                  <Link href={cta.href} className="btn-book-now" onClick={() => setMobileOpen(false)} style={{ justifyContent: 'center' }}>
                    {cta.label}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </nav>
    </>
  );
}
