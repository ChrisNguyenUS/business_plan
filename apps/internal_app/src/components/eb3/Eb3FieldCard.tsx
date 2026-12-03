'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { updateEb3Fields } from '@/actions/eb3'
import type { Eb3FieldName, FieldDef } from '@/lib/eb3/fields'
import type { Eb3CaseRow } from '@/lib/eb3/types'
import { formatCurrency, formatDate } from '@/lib/utils'

const SELECT =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

function show(def: FieldDef, value: string | number | null): React.ReactNode {
  if (value === null || value === '') return <span className="text-fg-tertiary">—</span>
  if (def.kind === 'date') return formatDate(String(value))
  if (def.kind === 'money') return formatCurrency(Number(value))
  if (def.kind === 'wage_unit') return value === 'hour' ? 'per hour' : 'per year'
  return String(value)
}

/** One section of the record page: read view, or a form that saves the whole group. */
export function Eb3FieldCard({
  caseId,
  group,
  title,
  note,
  fields,
  values,
}: {
  caseId: string
  group: 'dates' | 'employer'
  title: string
  note?: string
  fields: FieldDef[]
  values: Pick<Eb3CaseRow, Eb3FieldName>
}) {
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = await updateEb3Fields(caseId, group, data)
        if (result.ok) setEditing(false)
        else setError(result.error)
      } catch {
        setError('Could not save. Try again.')
      }
    })
  }

  return (
    <section aria-label={title} className="rounded-lg border border-line bg-background">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <div>
          <h2 className="text-sm font-medium text-fg">{title}</h2>
          {note && <p className="text-xs text-fg-tertiary">{note}</p>}
        </div>
        {!editing && (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            Edit
          </Button>
        )}
      </div>
      {editing ? (
        <form onSubmit={submit} className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((def) => {
              const id = `${group}-${def.name}`
              const value = values[def.name]
              return (
                <div key={def.name} className="space-y-1">
                  <label htmlFor={id} className="text-xs text-fg-secondary">{def.label}</label>
                  {def.kind === 'wage_unit' ? (
                    <select id={id} name={def.name} defaultValue={value === null ? '' : String(value)} className={SELECT}>
                      <option value="">—</option>
                      <option value="hour">per hour</option>
                      <option value="year">per year</option>
                    </select>
                  ) : (
                    <Input
                      id={id}
                      name={def.name}
                      type={def.kind === 'date' ? 'date' : 'text'}
                      inputMode={def.kind === 'money' ? 'decimal' : undefined}
                      defaultValue={value === null ? '' : String(value)}
                    />
                  )}
                </div>
              )
            })}
          </div>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </form>
      ) : (
        <dl className="grid gap-x-6 gap-y-2 p-4 text-sm sm:grid-cols-2">
          {fields.map((def) => (
            <div key={def.name} className="flex justify-between gap-3 sm:block">
              <dt className="text-xs text-fg-tertiary">{def.label}</dt>
              <dd className="text-fg">{show(def, values[def.name])}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}
