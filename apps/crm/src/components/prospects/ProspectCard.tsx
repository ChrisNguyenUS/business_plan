import Link from 'next/link'
import { Phone } from 'lucide-react'
import { RowActions } from './RowActions'
import { StagePill } from './StagePill'
import { OwnerCell } from './OwnerCell'
import { FollowUpChip } from '@/components/followup/FollowUpChip'
import { LastContactCell } from './LastContactCell'
import type { LastContact } from '@/lib/crm/last-contact'
import type { FollowView } from '@/lib/followup/view'
import type { ListProspect } from '@/lib/crm/list'
import { isOpenStage } from '@/lib/crm/stages'

/** Mobile row (under 768px) for Today and the list: the same chips and names as the tables. */
export function ProspectCard({ prospect: p, view, ownerName, todo, last }: { prospect: ListProspect; view: FollowView; ownerName: string | null; todo?: React.ReactNode; last?: LastContact }) {
  return (
    <li className="flex flex-col rounded-xl border border-neutral-200 bg-white shadow-[0_1px_2px_rgb(0_0_0/0.03)]">
      <Link href={`/prospects/${p.id}`} className="flex min-w-0 flex-col gap-2 p-3.5 pb-2">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="block truncate font-medium text-neutral-900">{p.full_name}</span>
            {p.phone && (
              <span className="mt-0.5 flex items-center gap-1 text-xs text-neutral-500">
                <Phone className="size-3" aria-hidden /> {p.phone}
              </span>
            )}
          </span>
          <StagePill stage={p.stage} />
        </span>
        {todo}
        {last && <LastContactCell last={last} compact closed={!isOpenStage(p.stage)} />}
        <span className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <FollowUpChip view={view} />
          <OwnerCell name={ownerName} />
        </span>
      </Link>
      <div className="flex justify-end border-t border-neutral-100 px-2.5 py-2">
        <RowActions id={p.id} name={p.full_name} phone={p.phone} />
      </div>
    </li>
  )
}
