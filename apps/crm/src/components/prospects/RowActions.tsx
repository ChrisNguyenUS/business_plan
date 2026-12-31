'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarPlus, ChevronRight, MessageSquarePlus, Phone } from 'lucide-react'
import { Tip } from '@/components/ui/tip'
import { telHref } from '@/lib/crm/phone'
import { vi } from '@/i18n/vi'

const btn =
  'flex size-10 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-600 transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand-500/30'

/** Gọi · Ghi nhận nói chuyện · Đặt lịch liên hệ · Mở chi tiết. Gọi dials and, like Ghi nhận, opens the detail page with the log form; Đặt lịch opens it with the schedule form. */
export function RowActions({ id, name, phone, open = false }: { id: string; name: string; phone: string | null; open?: boolean }) {
  const router = useRouter()
  return (
    <div className="flex items-center justify-end gap-1.5">
      {phone && (
        <Tip label={vi.detail.call}>
          <a href={telHref(phone)} onClick={() => router.push(`/prospects/${id}?do=log`)} aria-label={`${vi.detail.call} ${name}`} className={btn}>
            <Phone className="size-4" aria-hidden />
          </a>
        </Tip>
      )}
      <Tip label={vi.rowActions.log}>
        <Link href={`/prospects/${id}?do=log`} aria-label={`${vi.rowActions.log} — ${name}`} className={btn}>
          <MessageSquarePlus className="size-4" aria-hidden />
        </Link>
      </Tip>
      <Tip label={vi.rowActions.followUp} align={open ? 'center' : 'end'}>
        <Link href={`/prospects/${id}?do=followup`} aria-label={`${vi.rowActions.followUp} — ${name}`} className={btn}>
          <CalendarPlus className="size-4" aria-hidden />
        </Link>
      </Tip>
      {open && (
        <Tip label={vi.rowActions.open} align="end">
          <Link href={`/prospects/${id}`} aria-label={`${vi.rowActions.open} — ${name}`} className={btn}>
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </Tip>
      )}
    </div>
  )
}
