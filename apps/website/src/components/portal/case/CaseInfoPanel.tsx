import { infoSections } from '@/lib/portal/case-info';
import type { PortalLocale } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { PortalEb3 } from '@/lib/portal/types';

export function CaseInfoPanel({ eb3, text, locale }: { eb3: PortalEb3; text: Eb3PortalCopy; locale: PortalLocale }) {
  const sections = infoSections(eb3, locale, text.info.basisPerm);
  return (
    <section aria-label={text.info.title} className="space-y-3">
      <h2 className="text-lg font-semibold text-charcoal">{text.info.title}</h2>
      {sections.map((section) => (
        <div key={section.key} className="rounded-2xl border border-border bg-white p-5">
          <h3 className="text-sm font-semibold text-charcoal">{text.info.sections[section.key]}</h3>
          <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
            {section.rows.map((row) => (
              <div key={row.id}>
                <dt className="text-xs text-muted-foreground">{text.info.rows[row.id]}</dt>
                <dd className={row.value ? 'text-charcoal' : 'text-muted-foreground'}>{row.value ?? text.placeholder[row.placeholder]}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </section>
  );
}
