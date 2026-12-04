'use client'

import { useState, useTransition } from 'react'
import { Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toggleFavorite } from '@/actions/views'
import type { FavoriteKind } from '@/lib/views/query'

const FAILED = 'Could not update favorites.'

/** The star in a record page header: flips at once, goes back if saving fails. */
export function FavoriteButton({
  kind,
  target,
  initial,
}: {
  kind: Exclude<FavoriteKind, 'view'>
  target: string
  initial: boolean
}) {
  const [on, setOn] = useState(initial)
  const [failed, setFailed] = useState(false)
  const [pending, startTransition] = useTransition()

  function click() {
    if (pending) return
    const next = !on
    setOn(next)
    setFailed(false)
    startTransition(async () => {
      try {
        const result = await toggleFavorite(kind, target, next)
        if (!result.ok) throw new Error(result.error)
      } catch {
        setOn(!next)
        setFailed(true)
      }
    })
  }

  return (
    <span className="flex items-center gap-1">
      {failed && (
        <span role="alert" className="text-xs text-red-600">
          {FAILED}
        </span>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={click}
        disabled={pending}
        aria-pressed={on}
        aria-label={on ? 'Remove from favorites' : 'Add to favorites'}
        title={failed ? FAILED : undefined}
      >
        <Star aria-hidden className={on ? 'fill-amber-400 text-amber-500' : 'text-fg-tertiary'} />
      </Button>
    </span>
  )
}
