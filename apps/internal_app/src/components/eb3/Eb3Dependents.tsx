'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { removeEb3Dependent, saveEb3Dependent } from '@/actions/eb3'
import type { Eb3Dependent } from '@/lib/eb3/types'
import { formatDate } from '@/lib/utils'

const RELATION_LABELS = { spouse: 'Spouse', child: 'Child' } as const
const SELECT =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

export function Eb3Dependents({ caseId, dependents }: { caseId: string; dependents: Eb3Dependent[] }) {
  const [editing, setEditing] = useState<string | null>(null) // dependent id, 'new', or null
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = await saveEb3Dependent(caseId, data)
        if (result.ok) setEditing(null)
        else setError(result.error)
      } catch {
        setError('Could not save. Try again.')
      }
    })
  }

  function remove(person: Eb3Dependent) {
    if (!window.confirm(`Remove ${person.full_name} from this case?`)) return
    setError(null)
    startTransition(async () => {
      try {
        const result = await removeEb3Dependent(caseId, person.id)
        if (!result.ok) setError(result.error)
      } catch {
        setError('Could not remove. Try again.')
      }
    })
  }

  const form = (person?: Eb3Dependent) => (
    <form onSubmit={save} className="space-y-3 p-4">
      {person && <input type="hidden" name="dependent_id" value={person.id} />}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <label htmlFor="dep-name" className="text-xs text-fg-secondary">Full name</label>
          <Input id="dep-name" name="full_name" defaultValue={person?.full_name ?? ''} />
        </div>
        <div className="space-y-1">
          <label htmlFor="dep-relation" className="text-xs text-fg-secondary">Relation</label>
          <select id="dep-relation" name="relation" defaultValue={person?.relation ?? 'spouse'} className={SELECT}>
            <option value="spouse">Spouse</option>
            <option value="child">Child</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="dep-dob" className="text-xs text-fg-secondary">Date of birth</label>
          <Input id="dep-dob" name="date_of_birth" type="date" defaultValue={person?.date_of_birth ?? ''} />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  )

  return (
    <section aria-label="People coming along" className="rounded-lg border border-line bg-background">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">People coming along</h2>
        {editing === null && (
          <Button variant="ghost" size="sm" onClick={() => setEditing('new')}>
            Add person
          </Button>
        )}
      </div>
      {error && <p role="alert" className="px-4 pt-3 text-sm text-red-600">{error}</p>}
      {editing === 'new' && form()}
      {dependents.length === 0 && editing !== 'new' ? (
        <p className="px-4 py-4 text-sm text-fg-tertiary">No spouse or children on this case.</p>
      ) : (
        <ul className="divide-y divide-line-light">
          {dependents.map((person) =>
            editing === person.id ? (
              <li key={person.id}>{form(person)}</li>
            ) : (
              <li key={person.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
                <div>
                  <p className="text-fg">{person.full_name}</p>
                  <p className="text-xs text-fg-tertiary">
                    {RELATION_LABELS[person.relation]}
                    {person.date_of_birth ? ` · ${formatDate(person.date_of_birth)}` : ''}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="xs" onClick={() => setEditing(person.id)} aria-label={`Edit ${person.full_name}`}>
                    Edit
                  </Button>
                  <Button variant="ghost" size="xs" onClick={() => remove(person)} disabled={pending} aria-label={`Remove ${person.full_name}`}>
                    Remove
                  </Button>
                </div>
              </li>
            )
          )}
        </ul>
      )}
    </section>
  )
}
