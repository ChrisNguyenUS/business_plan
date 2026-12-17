import { Phone } from 'lucide-react'
import { telHref } from '@/lib/crm/phone'
import { vi } from '@/i18n/vi'

export function CallButton({ phone, name }: { phone: string; name: string }) {
  return (
    <a
      href={telHref(phone)}
      aria-label={`${vi.detail.call} ${name}`}
      className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100"
    >
      <Phone className="size-4" aria-hidden />
    </a>
  )
}
