import Link from 'next/link';
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import type { ServiceKey } from '@/lib/portal/types';

export function SuggestionsColumn({ services, copy, locale, calendlyUrl }: { services: ServiceKey[]; copy: PortalCopy; locale: PortalLocale; calendlyUrl: string }) {
  if (!services.length) return null;
  return (
    <aside aria-label={copy.suggestions} className="space-y-3">
      <h2 className="text-lg font-semibold text-charcoal">{copy.suggestions}</h2>
      {services.map((key) => (
        <article key={key} className="rounded-2xl border border-border bg-white p-4">
          <p className="font-semibold text-charcoal">{copy.service[key].name}</p>
          {key === 'insurance' && <p className="text-xs font-medium text-amber-700">{copy.texasOnly}</p>}
          <p className="mt-1 text-sm text-muted-foreground">{copy.service[key].line}</p>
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
    </aside>
  );
}
