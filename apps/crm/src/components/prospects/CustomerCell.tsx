import Link from 'next/link'
import { Phone } from 'lucide-react'
import { Avatar } from './Avatar'

/** Name (opens the detail page) with initials and phone. Shared by the Today and list tables. */
export function CustomerCell({ id, name, phone }: { id: string; name: string; phone: string | null }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={name} size="md" />
      <div className="min-w-0">
        <Link href={`/prospects/${id}`} className="block truncate font-medium text-neutral-900 hover:text-violet-700 hover:underline">{name}</Link>
        {phone && (
          <span className="mt-0.5 flex items-center gap-1 text-xs text-neutral-500">
            <Phone className="size-3" aria-hidden /> {phone}
          </span>
        )}
      </div>
    </div>
  )
}
