'use client'

import { Button } from '@/components/ui/button'
import { Trash2 } from 'lucide-react'
import { useState, useTransition } from 'react'
import { deleteClient } from '@/actions/clients'
import { useT, useErr } from '@/i18n/client'

/** Admin-only. The server refuses while the client still has cases or jobs. */
export default function DeleteClientButton({ id, name }: { id: string; name: string }) {
  const t = useT()
  const tr = useErr()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function remove() {
    if (!window.confirm(t.clients.remove.confirm(name))) return
    setError(null)
    startTransition(async () => {
      // On success the action redirects to /clients and never returns.
      const result = await deleteClient(id)
      if (!result.ok) setError(tr(result.error))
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
        {pending ? t.common.deleting : t.common.delete}
      </Button>
      {error && <p className="absolute right-0 top-full z-50 mt-1 w-64 rounded-md border border-line bg-background px-2 py-1 shadow-md text-xs text-red-600 text-right">{error}</p>}
    </div>
  )
}
