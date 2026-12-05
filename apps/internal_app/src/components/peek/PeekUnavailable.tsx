import { Button } from '@/components/ui/button'
import { SheetClose, SheetTitle } from '@/components/ui/sheet'

/** A peek link to a record that is gone or hidden from this user. */
export function PeekUnavailable() {
  return (
    <div className="space-y-3 p-4">
      <SheetTitle className="text-sm font-medium text-fg">Not available</SheetTitle>
      <p className="text-sm text-fg-secondary">This record isn&apos;t available.</p>
      <SheetClose asChild>
        <Button variant="outline" size="sm">
          Close
        </Button>
      </SheetClose>
    </div>
  )
}
