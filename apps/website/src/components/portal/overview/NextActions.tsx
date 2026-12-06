import Link from 'next/link';
import type { PortalCopy } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { Milestone } from '@/lib/portal/milestones';

/** Renders nothing when Manna needs nothing from the client: no empty alert card. */
export function NextActions({ items, text, stageLabels, caseHref }: { items: Milestone[]; text: Eb3PortalCopy; stageLabels: PortalCopy['eb3Stage']; caseHref: string }) {
  if (items.length === 0) return null;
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
            <Link href={`${caseHref}#milestone-${m.stage}`} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90">
              {text.next.view}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
