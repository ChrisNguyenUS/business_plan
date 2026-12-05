import { Fragment } from 'react'

/** Label / value rows; values may be 3c inline cells. */
export function PeekFields({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[7rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 text-sm">
      {rows.map(([label, value]) => (
        <Fragment key={label}>
          <dt className="pt-0.5 text-xs text-fg-tertiary">{label}</dt>
          <dd className="min-w-0">{value ?? '—'}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

export function PeekSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="space-y-1.5">
      <h3 className="text-xs font-medium text-fg-secondary">{title}</h3>
      {children}
    </section>
  )
}
