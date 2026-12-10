'use client'

import { useRef, useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { cn } from 'cn'
import { useT, useErr } from '@/i18n/client'
import type { Result } from '@/lib/jobs/types'
import { SaveWarning } from './save-warning'

/**
 * A table cell staff can edit in place: click (or Enter), type, Enter or
 * click away to save, Esc to cancel. The new value shows at once and goes
 * back if the server refuses. Key it by the server value in the caller so a
 * fresh value from the server remounts it.
 */
export function InlineText({
  label,
  value,
  type = 'text',
  validate,
  onSave,
  render,
  className,
}: {
  label: string
  value: string | null
  type?: 'text' | 'date'
  validate: (raw: string) => Result<string | null>
  onSave: (value: string | null) => Promise<Result<{ value: string | null }>>
  render?: (value: string) => React.ReactNode
  className?: string
}) {
  const t = useT()
  const tr = useErr()
  const [shown, setShown] = useState(value)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [formatError, setFormatError] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  // True only while the input is open, so Enter + unmount (blur) or Esc + blur never save twice.
  const open = useRef(false)
  const button = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLInputElement>(null)

  function start() {
    open.current = true
    setDraft(shown ?? '')
    setFormatError(null)
    setEditing(true)
  }

  function close(refocus: boolean) {
    open.current = false
    setEditing(false)
    setFormatError(null)
    if (refocus) requestAnimationFrame(() => button.current?.focus())
  }

  function commit(refocus: boolean) {
    if (!open.current) return
    // An unfinished date reads as '' (badInput); never let that clear the stored date.
    if (field.current?.validity?.badInput) {
      setFormatError(t.list.inline.finishDate)
      return
    }
    const parsed = validate(draft)
    if (!parsed.ok) {
      setFormatError(tr(parsed.error))
      return
    }
    close(refocus)
    if (parsed.value === shown) return
    const before = shown
    setShown(parsed.value)
    setFailed(null)
    startTransition(async () => {
      try {
        const result = await onSave(parsed.value)
        if (!result.ok) throw new Error(tr(result.error))
        setShown(result.value.value)
      } catch (err) {
        unstable_rethrow(err)
        setShown(before)
        setFailed(err instanceof Error && err.message ? err.message : t.common.saveFailed)
      }
    })
  }

  if (editing) {
    return (
      <span className="block">
        <input
          ref={field}
          autoFocus
          type={type}
          aria-label={label}
          aria-invalid={formatError ? true : undefined}
          value={draft}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setDraft(event.target.value)
            setFormatError(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit(true)
            } else if (event.key === 'Escape') {
              event.preventDefault()
              close(true)
            }
          }}
          onBlur={() => commit(false)}
          className={cn(
            'h-6 w-full min-w-24 rounded-sm border bg-background px-1 text-sm text-fg outline-none',
            formatError ? 'border-red-500' : 'border-line-strong'
          )}
        />
        {formatError && (
          <span role="alert" className="block text-xs whitespace-normal text-red-600">
            {formatError}
          </span>
        )}
      </span>
    )
  }

  return (
    <span className="flex min-w-0 items-center gap-1">
      <button
        ref={button}
        type="button"
        onClick={start}
        aria-label={t.list.inline.edit(label)}
        title={shown ?? undefined}
        className={cn(
          'min-w-0 flex-1 cursor-text truncate rounded-sm px-0.5 text-left outline-none hover:ring-1 hover:ring-line focus-visible:ring-2 focus-visible:ring-ring',
          pending && 'opacity-60',
          className
        )}
      >
        {shown ? render ? render(shown) : shown : <span className="text-fg-tertiary">—</span>}
      </button>
      {failed && <SaveWarning reason={failed} />}
    </span>
  )
}
