'use client'

import { useState, useTransition } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { changeEb3Stage } from '@/actions/eb3'
import { useT, useErr } from '@/i18n/client'
import { STAGE_LABELS, stagesForPath, type Eb3Path, type Eb3Stage } from '@/lib/eb3/stages'

export function Eb3StageMenu({ caseId, path, stage }: { caseId: string; path: Eb3Path; stage: Eb3Stage }) {
  const dict = useT()
  const tr = useErr()
  const t = dict.eb3.menu
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function pick(next: Eb3Stage) {
    if (next === stage) return
    setError(null)
    startTransition(async () => {
      try {
        const result = await changeEb3Stage(caseId, next)
        if (!result.ok) setError(tr(result.error))
      } catch {
        setError(t.stageFailed)
      }
    })
  }

  return (
    <div className="relative">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={pending}>
            {pending ? t.saving : t.changeStage}
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          {stagesForPath(path).map((option) => (
            <DropdownMenuItem key={option} onSelect={() => pick(option)}>
              <Check className={option === stage ? 'text-primary' : 'invisible'} aria-hidden />
              {dict.statuses.eb3Stage[option] ?? STAGE_LABELS[option]}
            </DropdownMenuItem>
          ))}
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
