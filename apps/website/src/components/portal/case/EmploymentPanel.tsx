import { employmentRows } from '@/lib/portal/case-info';
import type { PortalLocale } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { PortalEb3 } from '@/lib/portal/types';

export function EmploymentPanel({ eb3, text, locale }: { eb3: PortalEb3; text: Eb3PortalCopy; locale: PortalLocale }) {
  const rows = employmentRows(eb3, locale, text.employment);
  return (
    <section aria-label={text.employment.title} className="rounded-2xl border border-border bg-white p-5">
      <h2 className="text-lg font-semibold text-charcoal">{text.employment.title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{text.employment.empty}</p>
      ) : (
        <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.id} className={r.id === 'description' ? 'sm:col-span-2' : undefined}>
              <dt className="text-xs text-muted-foreground">{text.employment.rows[r.id]}</dt>
              <dd className="text-charcoal">
                {r.id === 'description' ? (
                  <details>
                    <summary className="cursor-pointer font-medium text-primary">{text.employment.viewDetails}</summary>
                    <p className="mt-1 whitespace-pre-line">{r.value}</p>
                  </details>
                ) : (
                  r.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
