// apps/crm/src/components/prospects/ProspectForm.tsx
'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, useState, useTransition } from 'react'
import { checkDuplicates, createProspect, saveProspect } from '@/actions/prospects'
import { Button } from '@/components/ui/button'
import { RESIDENCES, SOURCES } from '@/lib/crm/stages'
import type { Prospect, TeamMember } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const field = 'min-h-11 w-full rounded-lg border border-neutral-200 bg-white px-3 text-base'

function Field({ label, name, error, children }: { label: string; name: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium" htmlFor={name}>
      {label}
      {children}
      {error && <span className="text-xs font-normal text-red-600">{error}</span>}
    </label>
  )
}

export function ProspectForm({ mode, team, meId, isAdmin, initial, onDone }: { mode: 'new' | 'edit'; team: TeamMember[]; meId: string | null; isAdmin: boolean; initial?: Prospect; onDone?: () => void }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [dupes, setDupes] = useState<{ id: string; full_name: string }[]>([])
  const [dupesConfirmed, setDupesConfirmed] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const skipCheck = useRef(false) // set by "save anyway" so that one submit skips the duplicate check

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const skipDuplicateCheck = dupesConfirmed || skipCheck.current
    skipCheck.current = false
    startTransition(async () => {
      setError('')
      setFieldErrors({})
      try {
        if (!skipDuplicateCheck) {
          const found = await checkDuplicates(String(form.get('phone') ?? ''), String(form.get('facebook_url') ?? ''), initial?.id ?? null)
          if (found.length > 0) {
            setDupes(found)
            return
          }
        }
        const result = mode === 'new' ? await createProspect(form) : await saveProspect(initial!.id, form)
        if (!result.ok) {
          setError(result.error)
          setFieldErrors(result.fieldErrors ?? {})
          return
        }
        if (mode === 'new' && result.value && 'id' in result.value) router.push(`/prospects/${result.value.id}`)
        else onDone?.()
      } catch {
        setError(vi.errors.network) // what was typed stays in the form
      }
    })
  }

  const v = initial
  return (
    <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-4 rounded-xl border border-neutral-200 bg-white p-4 md:p-6">
      <Field label={`${vi.form.fullName} *`} name="full_name" error={fieldErrors.full_name}>
        <input id="full_name" name="full_name" required maxLength={200} defaultValue={v?.full_name} className={field} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={vi.form.phone} name="phone" error={fieldErrors.phone}>
          <input id="phone" name="phone" type="tel" inputMode="tel" maxLength={40} defaultValue={v?.phone ?? ''} onChange={() => { setDupesConfirmed(false); skipCheck.current = false }} className={field} />
        </Field>
        <Field label={vi.form.email} name="email" error={fieldErrors.email}>
          <input id="email" name="email" type="email" maxLength={200} defaultValue={v?.email ?? ''} className={field} />
        </Field>
        <Field label={vi.form.facebookName} name="facebook_name" error={fieldErrors.facebook_name}>
          <input id="facebook_name" name="facebook_name" maxLength={200} defaultValue={v?.facebook_name ?? ''} className={field} />
        </Field>
        <Field label={vi.form.facebookUrl} name="facebook_url" error={fieldErrors.facebook_url}>
          <input id="facebook_url" name="facebook_url" type="url" maxLength={500} defaultValue={v?.facebook_url ?? ''} onChange={() => { setDupesConfirmed(false); skipCheck.current = false }} className={field} />
        </Field>
        <Field label={vi.form.source} name="source" error={fieldErrors.source}>
          <select id="source" name="source" defaultValue={v?.source ?? ''} className={field}>
            <option value="">{vi.form.none}</option>
            {SOURCES.map((s) => <option key={s} value={s}>{vi.source[s]}</option>)}
          </select>
        </Field>
        <Field label={vi.form.sourceDetail} name="source_detail" error={fieldErrors.source_detail}>
          <input id="source_detail" name="source_detail" maxLength={200} defaultValue={v?.source_detail ?? ''} className={field} />
        </Field>
        {mode === 'new' && (
          <Field label={vi.form.owner} name="owner_id" error={fieldErrors.owner_id}>
            <select id="owner_id" name="owner_id" defaultValue={meId ?? ''} className={field}>
              <option value="">{vi.detail.unclaimed}</option>
              {team
                .filter((m) => isAdmin || m.id === meId)
                .map((m) => <option key={m.id} value={m.id}>{m.full_name ?? m.id.slice(0, 8)}</option>)}
            </select>
          </Field>
        )}
        <Field label={vi.form.birthYear} name="birth_year" error={fieldErrors.birth_year}>
          <input id="birth_year" name="birth_year" inputMode="numeric" maxLength={4} defaultValue={v?.birth_year ?? ''} className={field} />
        </Field>
        <Field label={vi.form.city} name="city" error={fieldErrors.city}>
          <input id="city" name="city" maxLength={100} defaultValue={v?.city ?? ''} className={field} />
        </Field>
        <Field label={vi.form.stateRegion} name="state_region" error={fieldErrors.state_region}>
          <input id="state_region" name="state_region" maxLength={100} defaultValue={v?.state_region ?? ''} className={field} />
        </Field>
        <Field label={vi.form.residence} name="residence" error={fieldErrors.residence}>
          <select id="residence" name="residence" defaultValue={v?.residence ?? ''} className={field}>
            <option value="">{vi.form.none}</option>
            {RESIDENCES.map((r) => <option key={r} value={r}>{vi.residence[r]}</option>)}
          </select>
        </Field>
        <Field label={vi.form.childrenAges} name="children_ages" error={fieldErrors.children_ages}>
          <input id="children_ages" name="children_ages" inputMode="numeric" placeholder="14, 22" defaultValue={v?.children_ages.join(', ') ?? ''} className={field} />
        </Field>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input type="checkbox" name="has_spouse" defaultChecked={v?.has_spouse ?? false} className="size-5" />
        {vi.form.hasSpouse}
      </label>
      <Field label={vi.form.notes} name="notes" error={fieldErrors.notes}>
        <textarea id="notes" name="notes" rows={4} maxLength={10000} defaultValue={v?.notes ?? ''} className="w-full rounded-lg border border-neutral-200 bg-white p-3 text-base" />
      </Field>

      {dupes.length > 0 && !dupesConfirmed && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">{vi.form.duplicate}</p>
          <ul className="my-2 list-disc pl-5">
            {dupes.map((d) => <li key={d.id}><Link href={`/prospects/${d.id}`} className="underline">{d.full_name}</Link></li>)}
          </ul>
          <button type="button" className="min-h-11 underline" disabled={pending} onClick={() => { setDupesConfirmed(true); skipCheck.current = true; formRef.current?.requestSubmit(); skipCheck.current = false }}>{vi.form.duplicateConfirm}</button>
        </div>
      )}
      {error && <p className="text-sm font-medium text-red-600">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} className="min-h-11 flex-1 bg-violet-600 text-white hover:bg-violet-700">{pending ? vi.form.saving : vi.form.save}</Button>
        {mode === 'edit' && <Button type="button" variant="outline" className="min-h-11" onClick={onDone}>{vi.form.cancel}</Button>}
      </div>
    </form>
  )
}
