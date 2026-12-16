import Link from 'next/link'
import { Phone } from 'lucide-react'
import { Avatar } from './Avatar'
import { RowActions } from './RowActions'
import { StagePill } from './StagePill'
import { FollowUpBadge } from '@/components/followup/FollowUpBadge'
import { followUpStatus } from '@/lib/followup/status'
import type { Prospect } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

export function ProspectTable({ rows, names, now, tz }: { rows: Prospect[]; names: Map<string, string | null>; now: Date; tz: string }) {
  return (
    <table className="hidden w-full overflow-hidden rounded-xl border border-neutral-200 bg-white text-sm md:table">
      <thead className="bg-neutral-50 text-left text-xs font-medium text-neutral-500">
        <tr>
          <th className="p-3">{vi.list.name}</th>
          <th className="p-3">{vi.list.stageCol}</th>
          <th className="p-3">{vi.list.sourceCol}</th>
          <th className="p-3">{vi.list.followCol}</th>
          <th className="p-3">{vi.list.owner}</th>
          <th className="w-40 p-3"><span className="sr-only">{vi.rowActions.actions}</span></th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const owner = p.owner_id ? (names.get(p.owner_id) ?? null) : null
          return (
            <tr key={p.id} className="border-t border-neutral-100 hover:bg-neutral-50">
              <td className="p-3">
                <Link href={`/prospects/${p.id}`} className="block font-medium text-neutral-900 hover:underline">{p.full_name}</Link>
                {p.phone && (
                  <span className="mt-0.5 flex items-center gap-1 text-xs text-neutral-500">
                    <Phone className="size-3" aria-hidden /> {p.phone}
                  </span>
                )}
              </td>
              <td className="p-3"><StagePill stage={p.stage} /></td>
              <td className="p-3 text-neutral-700">{p.source ? vi.source[p.source] : '—'}</td>
              <td className="p-3"><FollowUpBadge follow={followUpStatus(p, now, tz)} /></td>
              <td className="p-3">
                {p.owner_id === null ? (
                  <span className="text-neutral-500">{vi.list.noOwner}</span>
                ) : (
                  <span className="flex items-center gap-2">
                    <Avatar name={owner ?? '?'} />
                    <span className="text-neutral-700">{owner ?? '—'}</span>
                  </span>
                )}
              </td>
              <td className="p-3"><RowActions id={p.id} name={p.full_name} phone={p.phone} /></td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
