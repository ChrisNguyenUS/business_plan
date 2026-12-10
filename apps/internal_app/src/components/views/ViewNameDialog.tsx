'use client'

import { useState, useTransition } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { useT } from '@/i18n/client'

export function ViewNameDialog({
  open,
  onOpenChange,
  title,
  initialName = '',
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  initialName?: string
  /** Resolves to an error to show, or null when saved (the parent then closes the dialog). */
  onSubmit: (name: string) => Promise<string | null>
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title}>
        {/* Mounted only while open, so every opening starts from initialName (no effect needed). */}
        <NameForm initialName={initialName} onSubmit={onSubmit} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function NameForm({
  initialName,
  onSubmit,
  onCancel,
}: {
  initialName: string
  onSubmit: (name: string) => Promise<string | null>
  onCancel: () => void
}) {
  const t = useT()
  const [name, setName] = useState(initialName)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const clean = name.trim()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!clean || pending) return
    setError(null)
    startTransition(async () => {
      try {
        const message = await onSubmit(clean)
        if (message) setError(message)
      } catch (err) {
        unstable_rethrow(err)
        setError(t.common.saveFailed)
      }
    })
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block space-y-1">
        <span className="text-xs text-fg-secondary">{t.list.views.nameLabel}</span>
        <input
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="h-8 w-full rounded-md border border-line bg-background px-2 text-sm text-fg outline-none focus:border-line-strong"
        />
      </label>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t.common.cancel}
        </Button>
        <Button type="submit" size="sm" disabled={!clean || pending}>
          {pending ? t.common.saving : t.common.save}
        </Button>
      </div>
    </form>
  )
}
