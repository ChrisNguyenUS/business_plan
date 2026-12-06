import { priorityDate } from '@/lib/portal/case-info';
import type { PortalLocale } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import { formatDay } from '@/lib/portal/model';
import type { Placeholder, PortalEb3 } from '@/lib/portal/types';

export function CaseSummary({ eb3, text, locale }: { eb3: PortalEb3; text: Eb3PortalCopy; locale: PortalLocale }) {
  const rows: { label: string; value: string | null; placeholder: Placeholder }[] = [
    { label: text.summary.caseType, value: text.summary.caseTypeValue, placeholder: 'pending' },
    { label: text.summary.priorityDate, value: formatDay(priorityDate(eb3).date, locale), placeholder: 'notYetEstablished' },
    { label: text.summary.permCase, value: eb3.perm_case_number, placeholder: 'notYetAssigned' },
    { label: text.summary.i140, value: eb3.i140_receipt, placeholder: 'notYetFiled' },
    ...(eb3.path === 'vn_consular' ? [{ label: text.summary.nvc, value: eb3.nvc_case_number, placeholder: 'notYetAssigned' as const }] : []),
  ];
  return (
    <aside aria-label={text.summary.title} className="h-fit rounded-2xl border border-border bg-white p-5">
      <h2 className="text-base font-semibold text-charcoal">{text.summary.title}</h2>
      <dl className="mt-3 space-y-2 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd className={r.value ? 'text-right text-charcoal' : 'text-right text-muted-foreground'}>{r.value ?? text.placeholder[r.placeholder]}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
