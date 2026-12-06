import type { DocumentsCopy } from '@/lib/portal/documents-copy';
import type { DocumentCounts } from '@/lib/portal/documents';

export function DocumentSummary({ counts, text }: { counts: DocumentCounts; text: DocumentsCopy }) {
  const stats = [
    { label: text.counts.toSubmit, value: counts.toSubmit, warn: false },
    { label: text.counts.received, value: counts.received, warn: false },
    { label: text.counts.underReview, value: counts.underReview, warn: false },
    { label: text.counts.approved, value: counts.approved, warn: false },
    { label: text.counts.actionRequired, value: counts.actionRequired, warn: counts.actionRequired > 0 },
  ];
  return (
    <section aria-label={text.counts.label}>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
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
