import type { PortalCopy, PortalLocale } from '@/lib/portal/copy';
import { eb3Track, formatDay } from '@/lib/portal/model';
import type { PortalEb3 } from '@/lib/portal/types';

export function Eb3Card({ record, copy, locale }: { record: PortalEb3; copy: PortalCopy; locale: PortalLocale }) {
  const track = eb3Track(record.path, record.stage);
  const facts = [
    [copy.priorityDate, formatDay(record.priority_date, locale)],
    [copy.employer, record.employer_name],
    [copy.position, record.job_title],
  ].filter((f): f is [string, string] => !!f[1]);
  return (
    <article className="rounded-2xl border border-border bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold text-charcoal">EB-3</h3>
        <span className="rounded-full bg-teal-light px-2.5 py-0.5 text-xs font-medium text-primary">{copy.eb3Stage[record.stage]}</span>
      </div>
      <ol className="mt-3 flex flex-wrap gap-1.5">
        {track.map((t) => (
          <li
            key={t.stage}
            aria-current={t.state === 'current' ? 'step' : undefined}
            className={`rounded-full px-2 py-0.5 text-xs ${t.state === 'done' ? 'bg-primary/10 text-primary' : t.state === 'current' ? 'bg-primary text-white' : 'bg-muted text-muted-foreground'}`}
          >
            {copy.eb3Stage[t.stage]}
          </li>
        ))}
      </ol>
      {facts.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
          {facts.map(([label, value]) => (
            <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-charcoal">{value}</dd></div>
          ))}
        </dl>
      )}
      {record.events.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-medium text-muted-foreground">{copy.updates}</p>
          <ul className="mt-1 space-y-1.5">
            {record.events.map((e, i) => (
              <li key={`${e.created_at}-${i}`} className="text-sm">
                <span className="text-xs text-muted-foreground">{formatDay(e.created_at, locale)} · </span>
                <span className="whitespace-pre-line text-charcoal">{e.kind === 'stage_change' && e.to_stage ? copy.movedTo(copy.eb3Stage[e.to_stage]) : e.body}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
