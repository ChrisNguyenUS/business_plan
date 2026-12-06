'use client';

import { useParams } from 'next/navigation';
import { PORTAL_COPY, toPortalLocale } from '@/lib/portal/copy';

export function PortalSpinner() {
  const params = useParams<{ locale?: string }>();
  const label = PORTAL_COPY[toPortalLocale(params?.locale)].eb3Portal.loading;
  return (
    <div role="status" aria-label={label} className="flex min-h-[40vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
    </div>
  );
}
