'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { peekHref } from '@/lib/peek/param'
import { isTyping } from '@/lib/search/is-typing'

/** The open panel. Closing drops `peek` from the address and keeps the filters. */
export function PeekSheet({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [open, setOpen] = useState(true)

  function onOpenChange(next: boolean) {
    if (next) return
    setOpen(false)
    router.push(peekHref(window.location.pathname, window.location.search, null), { scroll: false })
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        aria-describedby={undefined}
        // Radix hears Esc first (capture phase); while a field is being edited,
        // Esc belongs to that field (cancel the edit), and a second Esc closes.
        onEscapeKeyDown={(event) => {
          if (isTyping(document.activeElement)) event.preventDefault()
        }}
        className="gap-0 overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      >
        {children}
      </SheetContent>
    </Sheet>
  )
}
