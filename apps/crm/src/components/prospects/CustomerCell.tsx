import Link from 'next/link'
import { Phone } from 'lucide-react'
import type { CallStats } from '@/lib/crm/calls'
import { Avatar } from './Avatar'
import { CallCount } from './CallCount'

/** Name (opens the detail page) with initials and phone, plus the call count where the row has one. Shared by the Today and list tables. */
export function CustomerCell({ id, name, phone, calls }: { id: string; name: string; phone: string | null; calls?: CallStats }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={name} size="md" />
      <div className="min-w-0">
        <Link href={`/prospects/${id}`} className="block truncate font-medium text-neutral-900 hover:text-brand-700 hover:underline">{name}</Link>
        {phone && (
          <span className="mt-0.5 flex items-center gap-1 text-xs text-neutral-500">
            <Phone className="size-3" aria-hidden /> {phone}
          </span>
        )}
        <CallCount calls={calls} hasPhone={phone !== null} />
      </div>
    </div>
  )
}
