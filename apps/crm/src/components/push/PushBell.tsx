'use client'

import { Bell } from 'lucide-react'
import { vi } from '@/i18n/vi'
import { usePush } from './PushProvider'

const STYLES = {
  sidebar: 'relative flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900',
  header: 'relative flex size-11 shrink-0 items-center justify-center rounded-full text-brand-700 hover:bg-brand-50',
} as const

export function PushBell({ variant }: { variant: keyof typeof STYLES }) {
  const push = usePush()
  if (!push) return null
  const off = push.state !== null && push.state !== 'on'
  return (
    <button type="button" onClick={push.open} aria-label={off ? vi.push.bellOff : vi.push.bell} className={STYLES[variant]}>
      <span className="relative">
        <Bell className="size-5 text-brand-600" aria-hidden />
        {off && <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-amber-500 ring-2 ring-white" aria-hidden />}
      </span>
      {variant === 'sidebar' && <span className="flex-1 text-left">{vi.push.bell}</span>}
    </button>
  )
}
