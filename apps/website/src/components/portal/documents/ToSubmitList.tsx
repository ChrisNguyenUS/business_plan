import type { PortalLocale } from '@/lib/portal/copy';
import type { DocumentsCopy } from '@/lib/portal/documents-copy';
import { docTitle, isOverdue, type PersonGroup, type PortalDocRequest } from '@/lib/portal/documents';
import { formatDay } from '@/lib/portal/model';
import { DocStatusBadge } from './DocStatusBadge';

export function ToSubmitList({
  groups,
  text,
  locale,
  today,
  onUpload,
}: {
  groups: PersonGroup[];
  text: DocumentsCopy;
  locale: PortalLocale;
  today: string;
  onUpload: (request: PortalDocRequest) => void;
}) {
  if (groups.length === 0) return <p className="rounded-2xl border border-border bg-white p-5 text-sm text-muted-foreground">{text.emptyToSubmit}</p>;
  return (
    <div className="space-y-4">
      {groups.map(({ person, requests }) => (
        <section key={person.id ?? 'principal'} className="rounded-2xl border border-border bg-white p-5">
          <h2 className="text-base font-semibold text-charcoal">{person.name || text.relation[person.relation]}</h2>
          <ul className="mt-3 divide-y divide-border">
            {requests.map((r) => {
              const title = docTitle(r, locale);
              const due = r.due_on ? formatDay(r.due_on, locale) : null;
              return (
                <li key={r.id} id={`document-${r.id}`} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-charcoal">{title}</p>
                      <DocStatusBadge status={r.status} label={text.status[r.status]} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {[r.required ? text.required : text.optional, text.requestedOn(formatDay(r.requested_on, locale) ?? r.requested_on)].join(' · ')}
                      {due && (
                        <span className={isOverdue(r.due_on, today) ? 'font-medium text-red-600' : ''}>
                          {' · '}
                          {isOverdue(r.due_on, today) ? text.overdue(due) : text.dueOn(due)}
                        </span>
                      )}
                    </p>
                    {r.review_note && r.status === 'action_required' && (
                      <p className="whitespace-pre-line rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
                        <span className="font-medium">{text.fixReason}: </span>
                        {r.review_note}
                      </p>
                    )}
                    {r.instructions && (
                      <p className="whitespace-pre-line text-sm text-muted-foreground">
                        <span className="font-medium text-charcoal">{text.instructions}: </span>
                        {r.instructions}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpload(r)}
                    aria-label={`${r.files.length > 0 ? text.uploadNew : text.upload}: ${title}`}
                    className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90"
                  >
                    {r.files.length > 0 ? text.uploadNew : text.upload}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
