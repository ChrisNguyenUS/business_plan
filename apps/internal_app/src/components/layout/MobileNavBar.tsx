'use client'

import { SidebarTrigger } from '@/components/ui/sidebar'

/**
 * Below md the sidebar is a closed Sheet whose own triggers live inside it,
 * so phones and half-width windows need this bar to open the menu at all.
 */
export function MobileNavBar() {
  return (
    <div className="flex h-11 shrink-0 items-center border-b border-line px-2 md:hidden">
      <SidebarTrigger />
    </div>
  )
}
