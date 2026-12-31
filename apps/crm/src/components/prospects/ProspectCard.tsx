import Link from 'next/link'
import { Phone } from 'lucide-react'
import { CallCount } from './CallCount'
import { RowActions } from './RowActions'
import { StagePill } from './StagePill'
import { OwnerCell } from './OwnerCell'
import { FollowUpChip } from '@/components/followup/FollowUpChip'
import { TemperatureBadge } from './LastContactCell'
import type { LastContact } from '@/lib/crm/last-contact'
import type { FollowView } from '@/lib/followup/view'
import type { ListProspect } from '@/lib/crm/list'
import { isOpenStage } from '@/lib/crm/stages'
import { vi } from '@/i18n/vi'

/**
 * Mobile row for Today and the customer list. The info area opens the customer; the actions
 * below it stay separate buttons. With `last` (the list) the card shows one lead-temperature
 * badge instead of the follow-up chip, so the same "N days" never appears twice.
 */
export function ProspectCard({ prospect: p, view, ownerName, todo, last, selection }: { prospect: ListProspect; view: FollowView; ownerName: string | null; todo?: React.ReactNode; last?: LastContact; selection?: { checked: boolean; toggle: () => void } }) {
  return (
    <li className={`flex flex-col rounded-xl border bg-white shadow-[0_1px_2px_rgb(0_0_0/0.03)] ${selection?.checked ? 'border-brand-400' : 'border-neutral-200'}`}>
      {selection && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 border-b border-neutral-100 px-3.5 text-sm text-neutral-700">
          <input type="checkbox" aria-label={vi.bulk.selectOne(p.full_name)} checked={selection.checked} onChange={selection.toggle} className="size-[18px] accent-brand-600" />
          {vi.bulk.start}
        </label>
      )}
      <Link href={`/prospects/${p.id}`} className="flex min-w-0 flex-col gap-2 rounded-t-xl p-3.5 pb-3 active:bg-neutral-50">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold text-neutral-900">{p.full_name}</span>
            {p.phone && (
              <span className="mt-0.5 flex items-center gap-1 text-xs tabular-nums text-neutral-500">
                <Phone className="size-3" aria-hidden /> {p.phone}
              </span>
            )}
            <CallCount calls={p.calls} hasPhone={p.phone !== null} />
          </span>
          <StagePill stage={p.stage} />
        </span>
        {todo}
        <span className="flex min-w-0">
          {last ? <TemperatureBadge last={last} closed={!isOpenStage(p.stage)} /> : <FollowUpChip view={view} />}
        </span>
      </Link>
      <div className="flex items-center justify-between gap-2 border-t border-neutral-100 py-2 pl-3.5 pr-2.5 text-sm">
        <span className="flex min-w-0 flex-1"><OwnerCell name={ownerName} /></span>
        <RowActions id={p.id} name={p.full_name} phone={p.phone} />
      </div>
    </li>
  )
}
