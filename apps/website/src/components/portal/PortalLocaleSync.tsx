'use client';

import { useEffect } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { usePortalData } from './PortalDataProvider';
import { LOCALE_CHECK_KEY, swapLocale } from '@/lib/portal/profile';

/** Opens the portal in the client's saved language, at most once per browser session. */
export function PortalLocaleSync() {
  const { profile } = usePortalData();
  const params = useParams<{ locale: string }>();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (profile.status !== 'ready') return;
    try {
      if (sessionStorage.getItem(LOCALE_CHECK_KEY) === '1') return;
      sessionStorage.setItem(LOCALE_CHECK_KEY, '1');
    } catch {
      return; // storage blocked: never redirect rather than redirect on every page
    }
    const want = profile.profile?.preferred_language;
    if (want && want !== params.locale) router.replace(swapLocale(pathname, want) + window.location.search);
  }, [profile, params.locale, pathname, router]);

  return null;
}
