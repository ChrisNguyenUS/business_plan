'use client';

import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { PORTAL_COPY, toPortalLocale } from '@/lib/portal/copy';
import { hasPortalMenu } from '@/lib/portal/model';
import { usePortalData } from './PortalDataProvider';

/** Sidebar (desktop) / scrolling tabs (mobile) for EB-3 clients and clients with other services. Anyone else gets the bare page. */
export function PortalShell({ children }: { children: React.ReactNode }) {
  const { state, eb3List, selected, selectCase, unread, jobUnread } = usePortalData();
  const params = useParams<{ locale: string }>();
  const pathname = usePathname();
  const locale = toPortalLocale(params.locale);
  const copy = PORTAL_COPY[locale];
  const text = copy.eb3Portal;

  if (state.status !== 'ready' || !hasPortalMenu(state.data)) return <>{children}</>;

  const base = `/${locale}/portal`;
  const unreadTotal = Object.values(unread).reduce((a, b) => a + b, 0);
  const jobUnreadTotal = Object.values(jobUnread).reduce((a, b) => a + b, 0);
  const hasEb3 = eb3List.length > 0;
  const hasJobs = state.data.jobs.length > 0;
  const items: { href: string; label: string; active: boolean; badge?: number }[] = [
    { href: base, label: text.navOverview, active: pathname === base },
    ...(hasEb3
      ? [
          { href: `${base}/case`, label: text.navCase, active: pathname.startsWith(`${base}/case`) },
          { href: `${base}/family`, label: copy.family.nav, active: pathname.startsWith(`${base}/family`) },
          { href: `${base}/documents`, label: copy.documents.nav, active: pathname.startsWith(`${base}/documents`) },
          { href: `${base}/messages`, label: copy.messages.nav, active: pathname.startsWith(`${base}/messages`), badge: unreadTotal },
        ]
      : []),
    ...(hasJobs ? [{ href: `${base}/services`, label: copy.servicesPage.nav, active: pathname.startsWith(`${base}/services`), badge: jobUnreadTotal }] : []),
    { href: `${base}/profile`, label: copy.profile.nav, active: pathname.startsWith(`${base}/profile`) },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8 lg:px-8 lg:py-12">
      <aside className="mb-6 space-y-3 lg:mb-0">
        <nav aria-label={text.navLabel} className="flex gap-1 overflow-x-auto lg:flex-col">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.active ? 'page' : undefined}
              className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${item.active ? 'bg-teal-light text-primary' : 'text-charcoal hover:bg-muted'}`}
            >
              {item.label}
              {item.badge ? (
                <>
                  <span
                    aria-hidden="true"
                    className="ml-2 inline-flex min-w-5 justify-center rounded-full bg-red-600 px-1.5 text-xs font-semibold text-white"
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                  <span className="sr-only"> {copy.messages.unreadLabel(item.badge)}</span>
                </>
              ) : null}
            </Link>
          ))}
        </nav>
        {eb3List.length > 1 && (
          <select
            aria-label={text.casePicker}
            value={selected?.id ?? ''}
            onChange={(e) => selectCase(e.target.value)}
            className="w-full rounded-lg border border-border bg-white px-2 py-1.5 text-sm text-charcoal"
          >
            {eb3List.map((c) => (
              <option key={c.id} value={c.id}>
                {[c.employer_name ?? c.job_title ?? 'EB-3', copy.eb3Stage[c.stage]].join(' · ')}
              </option>
            ))}
          </select>
        )}
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
