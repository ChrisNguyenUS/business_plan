'use client'

import { useSyncExternalStore } from 'react'
import { Search } from 'lucide-react'
import { cn } from 'cn'
import { openCommandMenu } from './CommandMenu'
import { useT } from '@/i18n/client'

const noop = () => () => {}
const isMac = () => /Mac|iPhone|iPad/.test(window.navigator.platform)

/** Replaces the old sidebar search box: opens Cmd+K. */
export function SearchButton({ className }: { className?: string }) {
  // The server can't know the platform; it renders ⌘K and the client corrects it after hydration.
  const t = useT()
  const mac = useSyncExternalStore(noop, isMac, () => true)
  return (
    <button
      type="button"
      onClick={openCommandMenu}
      aria-keyshortcuts="Meta+K Control+K"
      className={cn(
        'flex h-7 w-full items-center gap-2 rounded-md px-2 text-sm text-fg-tertiary outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
    >
      <Search className="size-3.5 shrink-0" aria-hidden />
      <span className="flex-1 text-left">{t.shell.search}</span>
      <kbd className="hidden font-mono text-[10px] text-fg-tertiary md:inline">{mac ? '⌘K' : 'Ctrl K'}</kbd>
    </button>
  )
}
