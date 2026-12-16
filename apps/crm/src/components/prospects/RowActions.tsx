import Link from 'next/link'
import { CalendarPlus, MessageSquarePlus } from 'lucide-react'
import { CallButton } from './CallButton'
import { vi } from '@/i18n/vi'

const btn = 'flex size-11 shrink-0 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-violet-700'

/** Gọi · Ghi nói chuyện · Hẹn liên hệ. The last two open the prospect page with that form already open. */
export function RowActions({ id, name, phone }: { id: string; name: string; phone: string | null }) {
  return (
    <div className="flex items-center gap-1">
      {phone && <CallButton phone={phone} name={name} />}
      <Link href={`/prospects/${id}?do=log`} aria-label={`${vi.rowActions.log} — ${name}`} title={vi.rowActions.log} className={btn}>
        <MessageSquarePlus className="size-4" aria-hidden />
      </Link>
      <Link href={`/prospects/${id}?do=followup`} aria-label={`${vi.rowActions.followUp} — ${name}`} title={vi.rowActions.followUp} className={btn}>
        <CalendarPlus className="size-4" aria-hidden />
      </Link>
    </div>
  )
}
