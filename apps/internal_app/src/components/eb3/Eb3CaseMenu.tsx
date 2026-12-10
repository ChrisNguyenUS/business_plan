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
import { useT, useErr } from '@/i18n/client'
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
  const dict = useT()
  const tr = useErr()
  const t = dict.eb3.menu
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const other: Eb3Path = path === 'vn_consular' ? 'us_aos' : 'vn_consular'
  const movable = canChangePath(stage)
  const otherName = dict.statuses.eb3Path[other] ?? PATH_LABELS[other]

  function changePath() {
    if (!movable || !window.confirm(t.confirmMove(otherName))) return
    setError(null)
    startTransition(async () => {
      try {
        const result = await changeEb3Path(caseId, other)
        if (!result.ok) setError(tr(result.error))
      } catch {
        setError(t.pathFailed)
      }
    })
  }

  function remove() {
    if (
      !window.confirm(t.confirmDelete)
    ) {
      return
    }
    setError(null)
    startTransition(async () => {
      // On success the action redirects to /eb3 and never returns.
      try {
        const result = await removeEb3Case(caseId)
        if (!result.ok) setError(tr(result.error))
      } catch (err) {
        unstable_rethrow(err) // let Next's redirect through
        setError(t.deleteFailed)
      }
    })
  }

  return (
    <div className="relative">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={t.moreActions} disabled={pending}>
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-60">
          <DropdownMenuItem disabled={!movable} onSelect={changePath}>
            {t.moveTo(otherName)}
          </DropdownMenuItem>
          {!movable && (
            <DropdownMenuLabel className="text-xs font-normal text-fg-tertiary">{t.onlyBefore}</DropdownMenuLabel>
          )}
          {isAdmin && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={remove} className="text-destructive focus:text-destructive">
                {t.deleteCase}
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
