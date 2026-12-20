import Link from 'next/link'
import { Phone } from 'lucide-react'
import { RowActions } from './RowActions'
import { StagePill } from './StagePill'
import { OwnerCell } from './OwnerCell'
import { FollowUpChip } from '@/components/followup/FollowUpChip'
import { TemperatureBadge } from './LastContactCell'
import type { LastContact } from '@/lib/crm/last-contact'
import type { FollowView } from '@/lib/followup/view'
import type { ListProspect } from '@/lib/crm/list'
import { isOpenStage } from '@/lib/crm/stages'

/**
 * Mobile row for Today and the customer list. The info area opens the customer; the actions
 * below it stay separate buttons. With `last` (the list) the card shows one lead-temperature
 * badge instead of the follow-up chip, so the same "N days" never appears twice.
 */
export function ProspectCard({ prospect: p, view, ownerName, todo, last }: { prospect: ListProspect; view: FollowView; ownerName: string | null; todo?: React.ReactNode; last?: LastContact }) {
  return (
    <li className="flex flex-col rounded-xl border border-neutral-200 bg-white shadow-[0_1px_2px_rgb(0_0_0/0.03)]">
      <Link href={`/prospects/${p.id}`} className="flex min-w-0 flex-col gap-2 rounded-t-xl p-3.5 pb-3 active:bg-neutral-50">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-semibold text-neutral-900">{p.full_name}</span>
            {p.phone && (
              <span className="mt-0.5 flex items-center gap-1 text-xs tabular-nums text-neutral-500">
                <Phone className="size-3" aria-hidden /> {p.phone}
              </span>
            )}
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
