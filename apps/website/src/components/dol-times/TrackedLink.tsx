'use client';

import { trackGa } from '@/lib/analytics/events';

/** External link that sends one GA4 event on click (no personal data in params). */
export default function TrackedLink({ href, event, params, className, children }: {
  href: string;
  event: string;
  params?: Record<string, string>;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <a href={href} target="_blank" rel="noopener" className={className} onClick={() => trackGa(event, params ?? {})}>
      {children}
    </a>
  );
}
