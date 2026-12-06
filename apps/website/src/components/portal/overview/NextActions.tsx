import Link from 'next/link';
import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import type { DocumentsCopy } from '@/lib/portal/documents-copy';
import { docTitle, type DocumentAction } from '@/lib/portal/documents';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { Milestone } from '@/lib/portal/milestones';
import { formatDay } from '@/lib/portal/model';

const CTA = 'rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90';

/** Renders nothing when Manna needs nothing from the client: no empty alert card. */
export function NextActions({
  items,
  text,
  stageLabels,
  caseHref,
  documents = [],
  documentsHref,
  docText,
  locale = 'en',
}: {
  items: Milestone[];
  text: Eb3PortalCopy;
  stageLabels: PortalCopy['eb3Stage'];
  caseHref: string;
  documents?: DocumentAction[];
  documentsHref?: string;
  docText?: DocumentsCopy;
  locale?: PortalLocale;
}) {
  const docs = docText && documentsHref ? documents : [];
  if (items.length === 0 && docs.length === 0) return null;
  return (
    <section aria-label={text.next.title} className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
      <h2 className="text-lg font-semibold text-charcoal">{text.next.title}</h2>
      <ul className="mt-3 space-y-3">
        {items.map((m) => (
          <li key={m.stage} className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-charcoal">{stageLabels[m.stage]}</p>
              {m.clientNote && <p className="whitespace-pre-line text-sm text-muted-foreground">{m.clientNote}</p>}
            </div>
            <Link href={`${caseHref}#milestone-${m.stage}`} className={CTA}>
              {text.next.view}
            </Link>
          </li>
        ))}
        {docText &&
          documentsHref &&
          docs.map(({ request, person }) => {
            const due = request.due_on ? formatDay(request.due_on, locale) : null;
            return (
              <li key={request.id} className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-charcoal">{docTitle(request, locale)}</p>
                  <p className="text-sm text-muted-foreground">
                    {[person.name || docText.relation[person.relation], docText.status[request.status], due ? docText.next.due(due) : null].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <Link href={documentsHref} className={CTA}>
                  {docText.next.upload}
                </Link>
              </li>
            );
          })}
      </ul>
    </section>
  );
}
