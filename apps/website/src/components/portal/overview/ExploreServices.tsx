import Link from 'next/link';
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import { ownedServices, suggestServices } from '@/lib/portal/suggest';
import type { PortalData } from '@/lib/portal/types';

/** The old "other services" column, smaller and below the case. Same links and booking URLs. */
export function ExploreServices({ data, copy, text, locale, calendlyUrl }: { data: PortalData; copy: PortalCopy; text: Eb3PortalCopy; locale: PortalLocale; calendlyUrl: string }) {
  const services = suggestServices(ownedServices(data));
  if (services.length === 0) return null;
  return (
    <section aria-label={text.explore} className="space-y-3">
      <h2 className="text-base font-semibold text-charcoal">{text.explore}</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {services.map((key) => (
          <article key={key} className="flex flex-col rounded-2xl border border-border bg-white p-4">
            <p className="font-semibold text-charcoal">{copy.service[key].name}</p>
            {key === 'insurance' && <p className="text-xs font-medium text-amber-700">{copy.texasOnly}</p>}
            <p className="mt-1 flex-1 text-sm text-muted-foreground">{copy.service[key].line}</p>
            <div className="mt-3 flex gap-2">
              <Link href={`/${locale}/services/${key}`} className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-muted">{copy.learnMore}</Link>
              <a
                href={`${calendlyUrl}?utm_source=portal&utm_medium=suggestion&utm_campaign=${key}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-[#1e293b] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#0f172a]"
              >
                {copy.book}
              </a>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
