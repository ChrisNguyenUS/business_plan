'use client'

import { useState, useTransition } from 'react'
import { Ellipsis } from 'lucide-react'
import { unstable_rethrow } from 'next/navigation'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { changeEb3Path, removeEb3Case } from '@/actions/eb3'
import { PATH_LABELS, canChangePath, type Eb3Path, type Eb3Stage } from '@/lib/eb3/stages'

export function Eb3CaseMenu({
  caseId,
  path,
  stage,
  isAdmin,
}: {
  caseId: string
  path: Eb3Path
  stage: Eb3Stage
  isAdmin: boolean
}) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const other: Eb3Path = path === 'vn_consular' ? 'us_aos' : 'vn_consular'
  const movable = canChangePath(stage)

  function changePath() {
    if (!movable || !window.confirm(`Move this case to ${PATH_LABELS[other]}?`)) return
    setError(null)
    startTransition(async () => {
      try {
        const result = await changeEb3Path(caseId, other)
        if (!result.ok) setError(result.error)
      } catch {
        setError('Could not change the path. Try again.')
      }
    })
  }

  function remove() {
    if (
      !window.confirm(
        'Permanently delete this EB-3 case, its timeline and its people? Payments stay on record. This cannot be undone.'
      )
    ) {
      return
    }
    setError(null)
    startTransition(async () => {
      // On success the action redirects to /eb3 and never returns.
      try {
        const result = await removeEb3Case(caseId)
        if (!result.ok) setError(result.error)
      } catch (err) {
        unstable_rethrow(err) // let Next's redirect through
        setError('Could not delete the case. Try again.')
      }
    })
  }

  return (
    <div className="relative">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="More actions" disabled={pending}>
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-60">
          <DropdownMenuItem disabled={!movable} onSelect={changePath}>
            Move to {PATH_LABELS[other]}
          </DropdownMenuItem>
          {!movable && (
            <DropdownMenuLabel className="text-xs font-normal text-fg-tertiary">Only before NVC or I-485</DropdownMenuLabel>
          )}
          {isAdmin && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={remove} className="text-destructive focus:text-destructive">
                Delete case
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {error && (
        <p role="alert" className="absolute top-full right-0 z-50 mt-1 w-64 rounded-md border border-line bg-background px-2 py-1 text-right text-xs text-red-600 shadow-md">
          {error}
        </p>
      )}
    </div>
  )
}
