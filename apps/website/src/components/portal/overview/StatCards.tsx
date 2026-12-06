import type { PortalCopy } from '@/lib/portal/copy';
import type { Eb3PortalCopy } from '@/lib/portal/eb3-copy';
import type { PortalEb3 } from '@/lib/portal/types';

/** Only numbers the database can back: the stage, the people on the case, open actions, documents received. */
export function StatCards({
  eb3,
  pending,
  text,
  stageLabels,
  documentsReceived,
  documentsLabel,
}: {
  eb3: PortalEb3;
  pending: number;
  text: Eb3PortalCopy;
  stageLabels: PortalCopy['eb3Stage'];
  documentsReceived?: number;
  documentsLabel?: string;
}) {
  const stats = [
    { label: text.stats.stage, value: stageLabels[eb3.stage], warn: false },
    { label: text.stats.family, value: String(1 + eb3.dependents_count), warn: false },
    { label: text.stats.pending, value: String(pending), warn: pending > 0 },
    ...(documentsReceived === undefined || !documentsLabel ? [] : [{ label: documentsLabel, value: String(documentsReceived), warn: false }]),
  ];
  return (
    <section aria-label={text.stats.label}>
      <dl className={`grid gap-3 ${stats.length === 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
        {stats.map((s) => (
          <div key={s.label} className={`rounded-2xl border p-4 ${s.warn ? 'border-amber-200 bg-amber-50/60' : 'border-border bg-white'}`}>
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="mt-1 text-lg font-semibold text-charcoal">{s.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
