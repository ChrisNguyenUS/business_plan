'use client'

import { Search } from 'lucide-react'
import { cn } from 'cn'
import { openCommandMenu } from './CommandMenu'

/** Replaces the old sidebar search box: opens Cmd+K. */
export function SearchButton({ className }: { className?: string }) {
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
      <span className="flex-1 text-left">Search…</span>
      <kbd className="font-mono text-[10px] text-fg-tertiary">⌘K</kbd>
    </button>
  )
}
