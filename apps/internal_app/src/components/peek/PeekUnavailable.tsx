'use client'

import { Button } from '@/components/ui/button'
import { SheetClose, SheetTitle } from '@/components/ui/sheet'
import { useT } from '@/i18n/client'

/** A peek link to a record that is gone or hidden from this user. */
export function PeekUnavailable() {
  const t = useT().peek
  return (
    <div className="space-y-3 p-4">
      <SheetTitle className="text-sm font-medium text-fg">{t.notAvailable}</SheetTitle>
      <p className="text-sm text-fg-secondary">{t.notAvailableBody}</p>
      <SheetClose asChild>
        <Button variant="outline" size="sm">
          {t.close}
        </Button>
      </SheetClose>
    </div>
  )
}
