'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { removeEb3Dependent, saveEb3Dependent } from '@/actions/eb3'
import type { Eb3Dependent } from '@/lib/eb3/types'
import type { Eb3Principal } from '@/lib/eb3/family-db'
import {
  ageOn, APPLICANT_STATUS_LABELS, APPLICANT_STATUSES, MISSING_LABELS, missingFields, passportState, type FamilyFacts,
} from '@/lib/eb3/family'
import { formatDate } from '@/lib/utils'

const RELATION_LABELS = { spouse: 'Spouse', child: 'Child' } as const
const SELECT =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'
const AREA =
  'min-h-16 w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

function Badges({ facts, today }: { facts: FamilyFacts; today: string }) {
  const missing = missingFields(facts, today)
  const passport = passportState(facts.passport_expires_on, today)
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
      <span className={`rounded px-1.5 py-0.5 ${missing.length === 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
        {missing.length === 0 ? 'Complete' : 'Incomplete'}
      </span>
      {passport === 'expiring' && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">Passport expiring</span>}
      {passport === 'expired' && <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700">Passport expired</span>}
      {missing.length > 0 && <span className="text-fg-tertiary">Missing: {missing.map((m) => MISSING_LABELS[m]).join(', ')}</span>}
    </div>
  )
}

const ageText = (dob: string | null, today: string) => {
  const age = ageOn(dob, today)
  return age === null ? '—' : `${age} ${age === 1 ? 'year' : 'years'} old`
}

export function Eb3Dependents({
  caseId,
  dependents,
  principal,
  today,
}: {
  caseId: string
  dependents: Eb3Dependent[]
  principal: Eb3Principal | null
  today: string
}) {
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

  const field = (id: string, label: string, name: string, value: string | null | undefined, type = 'text') => (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs text-fg-secondary">{label}</label>
      <Input id={id} name={name} type={type} defaultValue={value ?? ''} />
    </div>
  )

  const form = (person?: Eb3Dependent) => (
    <form onSubmit={save} className="space-y-3 p-4">
      {person && <input type="hidden" name="dependent_id" value={person.id} />}
      <div className="grid gap-3 sm:grid-cols-3">
        {field('dep-first', 'First name', 'first_name', person?.first_name)}
        {field('dep-middle', 'Middle name', 'middle_name', person?.middle_name)}
        {field('dep-last', 'Last name', 'last_name', person?.last_name)}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <label htmlFor="dep-relation" className="text-xs text-fg-secondary">Relation</label>
          <select id="dep-relation" name="relation" defaultValue={person?.relation ?? 'spouse'} className={SELECT}>
            <option value="spouse">Spouse</option>
            <option value="child">Child</option>
          </select>
        </div>
        {field('dep-dob', 'Date of birth', 'date_of_birth', person?.date_of_birth, 'date')}
        <div className="space-y-1">
          <label htmlFor="dep-status" className="text-xs text-fg-secondary">Applicant status</label>
          <select id="dep-status" name="applicant_status" defaultValue={person?.applicant_status ?? 'included'} className={SELECT}>
            {APPLICANT_STATUSES.map((s) => (
              <option key={s} value={s}>{APPLICANT_STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {field('dep-cob', 'Country of birth', 'country_of_birth', person?.country_of_birth)}
        {field('dep-cit', 'Citizenship', 'citizenship_country', person?.citizenship_country)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {field('dep-passport', 'Passport number', 'passport_number', person?.passport_number)}
        {field('dep-passport-exp', 'Passport expiry', 'passport_expires_on', person?.passport_expires_on, 'date')}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="dep-client-note" className="text-xs text-fg-secondary">Note to client</label>
          <textarea id="dep-client-note" name="client_note" defaultValue={person?.client_note ?? ''} maxLength={1000} className={AREA} />
          <p className="text-[11px] text-amber-700">The client will see this.</p>
        </div>
        <div className="space-y-1">
          <label htmlFor="dep-internal-note" className="text-xs text-fg-secondary">Internal note</label>
          <textarea id="dep-internal-note" name="internal_note" defaultValue={person?.internal_note ?? ''} maxLength={2000} className={AREA} />
        </div>
      </div>
      <p className="text-[11px] text-fg-tertiary">The client sees names, dates, countries, applicant status, the last 4 passport characters and the note to client.</p>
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

  const principalName = principal ? [principal.first_name, principal.middle_name, principal.last_name].filter(Boolean).join(' ') : null

  return (
    <section aria-label="Family" className="rounded-lg border border-line bg-background">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium text-fg">Family</h2>
        {editing === null && (
          <Button variant="ghost" size="sm" onClick={() => setEditing('new')}>
            Add person
          </Button>
        )}
      </div>
      {error && <p role="alert" className="px-4 pt-3 text-sm text-red-600">{error}</p>}
      {editing === 'new' && form()}
      <ul className="divide-y divide-line-light">
        {principal && principalName && (
          <li aria-label={principalName} className="flex items-start justify-between gap-2 px-4 py-2 text-sm">
            <div>
              <p className="text-fg">{principalName}</p>
              <p className="text-xs text-fg-tertiary">Principal applicant · {ageText(principal.date_of_birth, today)}</p>
              <Badges facts={principal} today={today} />
            </div>
            <Link href={`/clients/${principal.id}`} className="text-xs font-medium text-brand">
              Edit in client profile
            </Link>
          </li>
        )}
        {dependents.map((person) =>
          editing === person.id ? (
            <li key={person.id} aria-label={person.full_name}>{form(person)}</li>
          ) : (
            <li key={person.id} aria-label={person.full_name} className="flex items-start justify-between gap-2 px-4 py-2 text-sm">
              <div>
                <p className="text-fg">{person.full_name}</p>
                <p className="text-xs text-fg-tertiary">
                  {RELATION_LABELS[person.relation]} · {ageText(person.date_of_birth, today)} · {APPLICANT_STATUS_LABELS[person.applicant_status]}
                  {person.date_of_birth ? ` · born ${formatDate(person.date_of_birth)}` : ''}
                </p>
                <Badges facts={person} today={today} />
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
      {dependents.length === 0 && editing !== 'new' && (
        <p className="px-4 py-4 text-sm text-fg-tertiary">No spouse or children on this case.</p>
      )}
    </section>
  )
}
