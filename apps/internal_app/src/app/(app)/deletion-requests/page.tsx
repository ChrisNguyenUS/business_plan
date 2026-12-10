import Link from 'next/link'
import { getDeletionRequests } from '@/actions/deletion-requests'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { actionLabel, entityHref, type DeletionRequestRow } from '@/lib/deletion/requests'
import DecisionButtons from '@/components/deletion/DecisionButtons'
import { Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Chip } from '@/components/ui/chip'
import type { ChipTone } from '@/lib/ui/chip-tones'
import { getLang } from '@/i18n/server'
import { dictionaryFor, type Dictionary } from '@/i18n/dictionaries'
import { formatStamp } from '@/i18n/format'
import type { Lang } from '@/i18n/lang'

export const dynamic = 'force-dynamic'

const STATUS_TONE: Record<DeletionRequestRow['status'], ChipTone> = {
  pending: 'amber',
  approved: 'teal',
  rejected: 'gray',
}

function formatDate(value: string | null, lang: Lang): string {
  return value ? formatStamp(value, lang) : '—'
}

function ItemCell({ row, t }: { row: DeletionRequestRow; t: Dictionary }) {
  // Approved case/client rows point at something that no longer exists.
  const gone = row.status === 'approved' && row.entity_type !== 'lead'
  return (
    <div>
      <p className="text-xs text-fg-tertiary">
        {t.deletion.actions[row.entity_type] ?? actionLabel(row.entity_type)}
      </p>
      {gone ? (
        <p className="text-sm font-medium text-fg-secondary">{row.entity_label}</p>
      ) : (
        <Link
          href={entityHref(row.entity_type, row.entity_id)}
          className="text-sm font-medium text-fg hover:underline"
        >
          {row.entity_label}
        </Link>
      )}
    </div>
  )
}

export default async function DeletionRequestsPage() {
  const [isAdmin, { pending, decided, names }] = await Promise.all([
    isCurrentUserAdmin(),
    getDeletionRequests(),
  ])
  const lang = await getLang()
  const t = dictionaryFor(lang)
  const p = t.deletion.page
  const who = (id: string | null) => (id ? names[id] ?? p.unknownPerson : '—')

  return (
    <>
      <PageHeader
        icon={Trash2}
        title={t.nav.deletionRequests}
        navLabel={t.shell.breadcrumb}
        actions={
          <span className="text-xs text-fg-tertiary">
            {isAdmin ? p.waiting(pending.length) : p.staffHint}
          </span>
        }
      />
      <div className="max-w-5xl space-y-6">
      <section className="space-y-2">
        <h3 className="text-sm font-medium text-fg-secondary">{p.pending}</h3>
        {pending.length === 0 ? (
          <p className="rounded-lg border border-line py-6 text-center text-sm text-fg-tertiary">{p.nothingWaiting}</p>
        ) : (
          <ul className="divide-y divide-line-light rounded-lg border border-line">
            {pending.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-6 px-4 py-3">
                <div className="space-y-1 min-w-0">
                  <ItemCell row={row} t={t} />
                  <p className="text-sm break-words text-fg-secondary">“{row.reason}”</p>
                  <p className="text-xs text-fg-tertiary">
                    {who(row.requested_by)} · {formatDate(row.created_at, lang)}
                  </p>
                </div>
                {isAdmin && <DecisionButtons requestId={row.id} action={t.deletion.actions[row.entity_type] ?? actionLabel(row.entity_type)} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium text-fg-secondary">{p.history}</h3>
        {decided.length === 0 ? (
          <p className="rounded-lg border border-line py-6 text-center text-sm text-fg-tertiary">{p.noDecisions}</p>
        ) : (
          <ul className="divide-y divide-line-light rounded-lg border border-line">
            {decided.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-6 px-4 py-3">
                <div className="space-y-1 min-w-0">
                  <ItemCell row={row} t={t} />
                  <p className="text-sm break-words text-fg-secondary">“{row.reason}”</p>
                  <p className="text-xs text-fg-tertiary">
                    {p.requestedBy(who(row.requested_by), formatDate(row.created_at, lang))}
                    {p.decidedBy(who(row.decided_by), formatDate(row.decided_at, lang))}
                  </p>
                  {row.decision_note && (
                    <p className="text-xs text-fg-secondary">{p.note(row.decision_note)}</p>
                  )}
                </div>
                <Chip tone={STATUS_TONE[row.status]} dot className="shrink-0">
                  {p.statuses[row.status] ?? row.status}
                </Chip>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
    </>
  )
}
