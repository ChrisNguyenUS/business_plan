'use client'

import { Button } from '@/components/ui/button'
import { Trash2 } from 'lucide-react'
import { useState, useTransition } from 'react'
import { deleteCase } from '@/actions/cases'

/** Admin-only. Deleting a case also deletes its forms, documents and status history. */
export default function DeleteCaseButton({ id }: { id: string }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function remove() {
    if (
      !window.confirm(
        'Permanently delete this case and its forms, documents and status history? This cannot be undone.'
      )
    ) {
      return
    }
    setError(null)
    startTransition(async () => {
      // On success the action redirects to /cases and never returns.
      const result = await deleteCase(id)
      if (!result.ok) setError(result.error)
    })
  }

  return (
    <div className="relative flex flex-col items-end gap-1">
      <Button variant="destructive" size="sm"
        type="button"
        onClick={remove}
        disabled={pending}
      >
        <Trash2 className="size-3.5" aria-hidden />
        {pending ? 'Deleting…' : 'Delete'}
      </Button>
      {error && <p className="absolute right-0 top-full z-50 mt-1 w-64 rounded-md border border-line bg-background px-2 py-1 shadow-md text-xs text-red-600 text-right">{error}</p>}
    </div>
  )
}
