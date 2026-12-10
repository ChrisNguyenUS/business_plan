'use client'

import { SidebarTrigger } from '@/components/ui/sidebar'
import { SearchButton } from '@/components/search/SearchButton'
import { AskAiButton } from '@/components/ai/AskAiButton'
import { useT } from '@/i18n/client'

/**
 * Below md the sidebar is a closed Sheet whose own triggers live inside it,
 * so phones and half-width windows need this bar to open the menu at all.
 */
export function MobileNavBar() {
  const t = useT()
  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-2 md:hidden">
      <SidebarTrigger />
      <SearchButton className="w-auto flex-1" />
      <AskAiButton label={t.shell.aiAssistant} iconOnly className="size-7 shrink-0 justify-center rounded-md text-fg-tertiary hover:bg-sidebar-accent" />
    </div>
  )
}
