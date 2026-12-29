import Image from 'next/image'
import { vi } from '@/i18n/vi'
import { CrmNav } from '@/components/layout/CrmNav'
import { AssistantButton } from '@/components/ai/AssistantButton'
import { SignOutForm } from '@/components/layout/SignOutForm'
import { PushBell } from '@/components/push/PushBell'
import { TimeZoneSelect } from '@/components/time/TimeZoneSelect'

type Props = { userName: string; role: 'admin' | 'sales' | null; assistant?: boolean }

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0][0]
  const last = parts.length > 1 ? parts[parts.length - 1][0] : ''
  return (first + last).toUpperCase()
}

/** `compact` (phone header): only the mark below `sm`, the name stays for screen readers. */
function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Image src="/logo-mark.png" alt="" width={36} height={36} priority className="size-9 shrink-0" />
      <div className={compact ? 'sr-only leading-tight sm:not-sr-only' : 'leading-tight'}>
        <p className="font-semibold text-neutral-900">{vi.appName}</p>
        <p className="text-xs text-neutral-500">{vi.nav.tagline}</p>
      </div>
    </div>
  )
}

export function CrmHeader({ userName, role, assistant = false }: Props) {
  const roleLabel = role === 'admin' ? vi.nav.roleAdmin : role === 'sales' ? vi.nav.roleSales : ''
  const avatar = (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700" aria-hidden>
      {initials(userName)}
    </span>
  )
  return (
    <>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col justify-between border-r bg-white p-4 md:flex">
        <div className="flex flex-col gap-6">
          <Logo />
          <CrmNav variant="sidebar" />
          {assistant && <AssistantButton variant="sidebar" />}
          <PushBell variant="sidebar" />
        </div>
        <div className="flex flex-col gap-3 border-t pt-4">
        <TimeZoneSelect />
        <div className="flex items-center gap-3">
          {avatar}
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-medium text-neutral-900">{userName}</p>
            <p className="text-xs text-neutral-500">{roleLabel}</p>
          </div>
          <SignOutForm className="min-h-10 px-1 text-xs text-neutral-500 hover:text-neutral-900" />
        </div>
        </div>
      </aside>

      {/* Mobile top header + bottom tabs */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b bg-white px-4 py-2 md:hidden">
        <Logo compact />
        <div className="flex items-center gap-2">
          {assistant && <AssistantButton variant="header" />}
          <PushBell variant="header" />
          <TimeZoneSelect compact />
          {avatar}
          <SignOutForm className="min-h-11 px-1 text-xs text-neutral-500" />
        </div>
      </header>
      <CrmNav variant="tabs" />
    </>
  )
}
