'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BarChart3, CalendarCheck, LayoutDashboard, MessagesSquare, Plus, Users } from 'lucide-react'
import { vi } from '@/i18n/vi'

const ITEMS = [
  { href: '/overview', label: vi.nav.overview, Icon: LayoutDashboard },
  { href: '/today', label: vi.nav.today, Icon: CalendarCheck },
  { href: '/prospects', label: vi.nav.prospects, Icon: Users },
  { href: '/prospects/new', label: vi.nav.add, Icon: Plus },
  { href: '/reports', label: vi.nav.reports, Icon: BarChart3 },
]

// Chat is sidebar-only: the mobile bar keeps its four tabs and the add button (Today links to Chat).
const CHAT = { href: '/chat', label: vi.nav.chat, Icon: MessagesSquare }
const SIDEBAR_ITEMS = [ITEMS[0], ITEMS[1], CHAT, ...ITEMS.slice(2)]

// Exact match for /prospects so "Thêm khách" does not light up two items.
function isActive(pathname: string, href: string) {
  if (href === '/prospects') return pathname === '/prospects' || (pathname.startsWith('/prospects/') && pathname !== '/prospects/new')
  return pathname === href || pathname.startsWith(href + '/')
}

export function CrmNav({ variant }: { variant: 'sidebar' | 'tabs' }) {
  const pathname = usePathname()

  if (variant === 'sidebar') {
    return (
      <nav className="flex flex-col gap-1">
        {SIDEBAR_ITEMS.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(pathname, href) ? 'page' : undefined}
            className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium ${
              isActive(pathname, href) ? 'bg-brand-50 text-brand-700' : 'text-neutral-600 hover:bg-neutral-100'
            }`}
          >
            <Icon className="size-4" aria-hidden /> {label}
          </Link>
        ))}
      </nav>
    )
  }

  const [overview, today, prospects, add, reports] = ITEMS
  const tab = (item: (typeof ITEMS)[number]) => (
    <Link
      href={item.href}
      aria-current={isActive(pathname, item.href) ? 'page' : undefined}
      className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
        isActive(pathname, item.href) ? 'text-brand-700' : 'text-neutral-500'
      }`}
    >
      <item.Icon className="size-5" aria-hidden /> {item.label}
    </Link>
  )
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center border-t bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
      {tab(overview)}
      {tab(today)}
      <Link
        href={add.href}
        aria-label={add.label}
        className="-mt-6 flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white shadow-lg hover:bg-brand-700"
      >
        <Plus className="size-6" aria-hidden />
      </Link>
      {tab(prospects)}
      {tab(reports)}
    </nav>
  )
}
