'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { TriangleAlert } from 'lucide-react'
import ClientLookup from '@/components/clients/ClientLookup'
import { Button } from '@/components/ui/button'
import { createEb3Case, getEb3CasesForClient } from '@/actions/eb3'
import { useT, useErr } from '@/i18n/client'
import { CATEGORY_LABELS, EB3_CATEGORIES, EB3_PATHS, PATH_LABELS } from '@/lib/eb3/stages'
import type { ClientBrief } from '@/lib/jobs/types'

const SELECT =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

/** New cases always start at Screening; everything else is filled in on the record page. */
export function NewEb3CaseForm({
  initialClient,
  hasOpenCase,
}: {
  initialClient: ClientBrief | null
  hasOpenCase: boolean
}) {
  const router = useRouter()
  const dict = useT()
  const tr = useErr()
  const t = dict.eb3.new
  const [clientId, setClientId] = useState(initialClient?.id ?? '')
  const [openCase, setOpenCase] = useState(hasOpenCase)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  // Separate from saving: the open-case check must not disable the Create button.
  const [, startCheck] = useTransition()

  function pickClient(id: string) {
    setClientId(id)
    setOpenCase(false)
    startCheck(async () => {
      try {
        const existing = await getEb3CasesForClient(id)
        setOpenCase(existing.some((c) => c.stage !== 'cancelled'))
      } catch {
        // The warning is a courtesy; creating still works.
      }
    })
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    data.set('client_id', clientId)
    setError(null)
    startTransition(async () => {
      try {
        const result = await createEb3Case(data)
        if (result.ok) router.push(`/eb3/${result.value.id}`)
        else setError(tr(result.error))
      } catch {
        setError(t.createFailed)
      }
    })
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border border-line bg-background p-6">
      <ClientLookup
        value={clientId}
        onChange={(id) => pickClient(id)}
        initialName={initialClient ? `${initialClient.last_name}, ${initialClient.first_name}` : ''}
        title={t.client}
      />
      {openCase && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {t.openCase}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="eb3-path" className="text-sm text-fg-secondary">{t.path}</label>
          <select id="eb3-path" name="path" defaultValue="vn_consular" className={SELECT}>
            {EB3_PATHS.map((path) => (
              <option key={path} value={path}>{dict.statuses.eb3Path[path] ?? PATH_LABELS[path]}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="eb3-category" className="text-sm text-fg-secondary">{t.category}</label>
          <select id="eb3-category" name="visa_category" defaultValue="EB3_OW" className={SELECT}>
            {EB3_CATEGORIES.map((category) => (
              <option key={category} value={category}>{dict.statuses.eb3Category[category] ?? CATEGORY_LABELS[category]}</option>
            ))}
          </select>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? t.creating : t.create}
        </Button>
      </div>
    </form>
  )
}
