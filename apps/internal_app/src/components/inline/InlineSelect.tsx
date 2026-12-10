'use client'

import { useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useT, useErr } from '@/i18n/client'
import type { Result } from '@/lib/jobs/types'
import { SaveWarning } from './save-warning'

/** A chip that opens a menu; picking saves at once and goes back if refused. Key it by the server value. */
export function InlineSelect({
  label,
  value,
  options,
  render,
  onSave,
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  render: (value: string) => React.ReactNode
  onSave: (value: string) => Promise<Result<unknown>>
}) {
  const t = useT()
  const tr = useErr()
  const [shown, setShown] = useState(value)
  const [failed, setFailed] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function pick(next: string) {
    if (next === shown || pending) return
    const before = shown
    setShown(next)
    setFailed(null)
    startTransition(async () => {
      try {
        const result = await onSave(next)
        if (!result.ok) throw new Error(tr(result.error))
      } catch (err) {
        unstable_rethrow(err)
        setShown(before)
        setFailed(err instanceof Error && err.message ? err.message : t.common.saveFailed)
      }
    })
  }

  return (
    <span className="flex min-w-0 items-center gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t.list.inline.change(label)}
            disabled={pending}
            className="max-w-full rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            {render(shown)}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {options.map((option) => (
            <DropdownMenuItem key={option.value} onSelect={() => pick(option.value)}>
              {option.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {failed && <SaveWarning reason={failed} />}
    </span>
  )
}
