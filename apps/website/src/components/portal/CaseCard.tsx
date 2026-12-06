import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { formatDay } from '@/lib/portal/model';
import type { PortalCase } from '@/lib/portal/types';

export function CaseCard({ record, copy, locale }: { record: PortalCase; copy: PortalCopy; locale: PortalLocale }) {
  return (
    <article className="rounded-2xl border border-border bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold text-charcoal">{copy.caseTitle(record.case_type)}</h3>
        <span className="rounded-full bg-teal-light px-2.5 py-0.5 text-xs font-medium text-primary">{copy.caseStatus[record.status] ?? record.status}</span>
      </div>
      <ul className="mt-3 space-y-2">
        {record.forms.map((f) => (
          <li key={f.form_type} className="rounded-xl bg-muted/50 p-3 text-sm">
            <p className="font-medium text-charcoal">{f.form_type.toUpperCase()}</p>
            <p className="text-xs text-muted-foreground">{copy.receipt}: {f.receipt_number || copy.notYet}</p>
            {f.current_uscis_status && <p className="text-xs text-muted-foreground">{copy.uscisStatus}: {f.current_uscis_status}</p>}
            {f.last_checked_at && <p className="text-xs text-muted-foreground">{copy.lastChecked}: {formatDay(f.last_checked_at, locale)}</p>}
          </li>
        ))}
      </ul>
    </article>
  );
}
