import { UserRoundX } from 'lucide-react'
import { Avatar } from './Avatar'
import { vi } from '@/i18n/vi'

/** A staff name with initials, or a gray "Chưa phân công" badge. `name` comes from lib/crm/team. */
export function OwnerCell({ name }: { name: string | null }) {
  if (!name) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-neutral-100 px-2 py-1 text-xs font-medium text-neutral-600">
        <UserRoundX className="size-3.5" aria-hidden /> {vi.team.unassigned}
      </span>
    )
  }
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar name={name} />
      <span className="truncate text-neutral-800">{name}</span>
    </span>
  )
}
