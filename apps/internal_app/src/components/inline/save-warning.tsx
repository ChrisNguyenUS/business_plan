import { TriangleAlert } from 'lucide-react'

/** The ⚠ next to a cell whose last save was refused; the reason is in the tooltip and read aloud. */
export function SaveWarning({ reason }: { reason: string }) {
  return (
    <span className="shrink-0 text-amber-600" title={reason}>
      <TriangleAlert className="size-3.5" aria-hidden />
      <span role="alert" className="sr-only">
        Not saved: {reason}
      </span>
    </span>
  )
}
