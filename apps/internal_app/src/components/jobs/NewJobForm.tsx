'use client'

import { Button } from '@/components/ui/button'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createJobFromTemplate } from '@/actions/jobs'
import ClientLookup from '@/components/clients/ClientLookup'
import type { JobTemplateSummary } from '@/lib/jobs/types'


export default function NewJobForm({
  templates,
  initialClient,
}: {
  templates: JobTemplateSummary[]
  initialClient: { id: string; name: string } | null
}) {
  const router = useRouter()
  const [clientId, setClientId] = useState(initialClient?.id ?? '')
  const [templateKey, setTemplateKey] = useState('')
  const [fee, setFee] = useState('')
  const [deadline, setDeadline] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  // Stays true after a successful create: router.push is still in flight when
  // the transition ends, and a second click would make a second job.
  const [created, setCreated] = useState(false)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!clientId) {
      setError('Choose a client.')
      return
    }
    if (!templateKey) {
      setError('Choose a service template.')
      return
    }
    startTransition(async () => {
      const data = new FormData()
      data.set('client_id', clientId)
      data.set('template_key', templateKey)
      data.set('fee', fee)
      data.set('deadline', deadline)
      data.set('notes', notes)
      const result = await createJobFromTemplate(data)
      if (result.ok) {
        setCreated(true)
        router.push(`/jobs/${result.value.id}`)
      } else {
        setError(result.error)
      }
    })
  }

  return (
    <form onSubmit={submit} className="space-y-8 max-w-3xl">
      <div className="bg-background rounded-lg p-6 border border-line">
        <h3 className="text-sm font-medium text-fg mb-4 pb-3 border-b border-line">
          Client
        </h3>
        <ClientLookup
          value={clientId}
          onChange={(id) => setClientId(id)}
          initialName={initialClient?.name ?? ''}
        />
      </div>

      <div className="bg-background rounded-lg p-6 border border-line">
        <h3 className="text-sm font-medium text-fg mb-4 pb-3 border-b border-line">
          Service
        </h3>
        {templates.length === 0 ? (
          <p className="text-sm text-fg-tertiary">No service templates are available.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3" role="radiogroup" aria-label="Service template">
            {templates.map((t) => {
              const selected = templateKey === t.key
              return (
                <button
                  key={t.key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setTemplateKey(t.key)}
                  className={`text-left rounded-lg border p-4 transition-colors ${
                    selected
                      ? 'border-brand bg-brand-soft'
                      : 'border-line hover:bg-surface-secondary'
                  }`}
                >
                  <p className="text-sm font-medium text-fg">{t.title_en}</p>
                  <p className="text-xs text-fg-tertiary">{t.title_vi}</p>
                  <p className="mt-2 text-xs text-fg-secondary">{t.description_en}</p>
                  <p className="mt-2 text-xs text-fg-tertiary">{t.step_count} steps</p>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className="bg-background rounded-lg p-6 border border-line">
        <h3 className="text-sm font-medium text-fg mb-4 pb-3 border-b border-line">
          Details
        </h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-fg-secondary">
              Fee (USD, optional)
            </span>
            <input
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              inputMode="decimal"
              placeholder="1,500"
              className="h-8 w-full rounded-md border border-line bg-background px-2.5 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-fg-secondary">
              Deadline (optional)
            </span>
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="h-8 w-full rounded-md border border-line bg-background px-2.5 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
            />
          </label>
          <label className="block md:col-span-2">
            <span className="mb-1 block text-xs font-medium text-fg-secondary">
              Notes (staff only, optional)
            </span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="w-full rounded-md border border-line bg-background px-2.5 py-2 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
            />
          </label>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm font-semibold text-red-600">
          {error}
        </p>
      )}

      <div className="flex items-center gap-3">
        <Button
          type="submit"
          disabled={pending || created}
        >
          {pending || created ? 'Creating…' : 'Create job'}
        </Button>
        <Button variant="outline"
          type="button"
          onClick={() => router.back()}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
