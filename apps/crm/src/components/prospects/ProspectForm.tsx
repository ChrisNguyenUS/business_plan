// apps/crm/src/components/prospects/ProspectForm.tsx
'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ChevronDown, CircleAlert, Globe, Link2, LoaderCircle, Mail, MapPin, Megaphone, NotebookPen, Phone, Plus, Trash2, UserRound, Users } from 'lucide-react'
import { checkDuplicates, createProspect, saveProspect } from '@/actions/prospects'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toaster'
import { AGE_OUT_CHECK_FROM, totalApplicants } from '@/lib/crm/family'
import { RESIDENCES, SOURCES } from '@/lib/crm/stages'
import type { Prospect, TeamMember } from '@/lib/crm/types'
import { parseProspectInput } from '@/lib/crm/validate'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'
import { OwnerPicker } from './OwnerPicker'

const MAX_CHILDREN = 15 // same cap as parseProspectInput

const control =
  'h-10 w-full rounded-[10px] border bg-white text-sm text-neutral-900 outline-none transition-colors placeholder:text-neutral-400 focus:ring-3'
const ok = 'border-neutral-200 hover:border-neutral-300 focus:border-brand-500 focus:ring-brand-500/15'
const bad = 'border-red-400 focus:border-red-500 focus:ring-red-500/15'

type Child = { key: number; age: string }

function childAgeValid(age: string) {
  return /^\d{1,2}$/.test(age.trim()) && Number(age) <= 60
}

function Section({ icon: Icon, title, hint, framed, children }: { icon: LucideIcon; title: string; hint: string; framed: boolean; children: React.ReactNode }) {
  return (
    <section className={framed ? 'rounded-xl border border-neutral-200 bg-white p-5 md:p-6' : 'border-t border-neutral-100 pt-5 first:border-t-0 first:pt-0'}>
      <header className="mb-5 flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-50 text-brand-600">
          <Icon className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-5 text-neutral-900">{title}</h2>
          <p className="text-xs text-neutral-500">{hint}</p>
        </div>
      </header>
      {children}
    </section>
  )
}

function Field({ label, name, error, required, className, children }: { label: string; name: string; error?: string; required?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ''}`}>
      <label htmlFor={name} className="text-[13px] font-medium text-neutral-700">
        {label}
        {required && <span className="ml-0.5 text-red-500" aria-hidden>*</span>}
      </label>
      {children}
      {error && <p id={`${name}-error`} className="text-xs text-red-600">{error}</p>}
    </div>
  )
}

/** Input with an optional leading icon; error state and aria wiring come from `error`. */
function TextInput({ name, error, icon: Icon, className, ...props }: { name: string; error?: string; icon?: LucideIcon } & React.ComponentProps<'input'>) {
  return (
    <div className="relative">
      {Icon && <Icon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />}
      <input
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        className={`${control} ${error ? bad : ok} ${Icon ? 'pl-9' : 'pl-3'} pr-3 ${className ?? ''}`}
        {...props}
      />
    </div>
  )
}

function Select({ name, error, icon: Icon, children, ...props }: { name: string; error?: string; icon?: LucideIcon } & React.ComponentProps<'select'>) {
  return (
    <div className="relative">
      {Icon && <Icon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />}
      <select
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        className={`${control} ${error ? bad : ok} ${Icon ? 'pl-9' : 'pl-3'} appearance-none pr-8`}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
    </div>
  )
}

export function ProspectForm({ mode, team, meId, isAdmin, initial, onDone }: { mode: 'new' | 'edit'; team: TeamMember[]; meId: string | null; isAdmin: boolean; initial?: Prospect; onDone?: () => void }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [attempted, setAttempted] = useState(false)
  const [dupes, setDupes] = useState<{ id: string; full_name: string }[]>([])
  const [dupesConfirmed, setDupesConfirmed] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [hasSpouse, setHasSpouse] = useState(initial?.has_spouse ?? false)
  const [children, setChildren] = useState<Child[]>(() => (initial?.children_ages ?? []).map((age, i) => ({ key: i, age: String(age) })))
  const [childErrors, setChildErrors] = useState<Set<number>>(new Set())
  const [focusKey, setFocusKey] = useState<number | null>(null)
  const nextKey = useRef(children.length)
  const formRef = useRef<HTMLFormElement>(null)
  const dirtyRef = useRef(false) // read by the leave-page listeners
  const skipCheck = useRef(false) // set by "save anyway" so that one submit skips the duplicate check
  const dupeRequest = useRef(0)

  const framed = mode === 'new'
  const v = initial

  // Warn before losing typed data: tab close / reload, and in-app links (sidebar, back arrow).
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => { if (dirtyRef.current) e.preventDefault() }
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]')
      if (!a || a.getAttribute('target') === '_blank') return
      if (!window.confirm(vi.form.leaveConfirm)) { e.preventDefault(); e.stopPropagation() }
      else dirtyRef.current = false
    }
    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('click', onClick, true) // capture: runs before next/link's handler
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [])

  function markDirty() {
    dirtyRef.current = true
    if (!dirty) setDirty(true)
  }

  function validate(form: FormData): Record<string, string> {
    const parsed = parseProspectInput(Object.fromEntries(form))
    return parsed.ok ? {} : (parsed.fieldErrors ?? {})
  }

  function badChildren(list: Child[]) {
    return new Set(list.filter((c) => !childAgeValid(c.age)).map((c) => c.key))
  }

  function onFormChange() {
    markDirty()
    // Once the user has tried to save, errors clear as soon as a field is fixed.
    if (attempted && formRef.current) setFieldErrors(validate(new FormData(formRef.current)))
  }

  function updateChildren(list: Child[]) {
    setChildren(list)
    markDirty()
    if (attempted) setChildErrors(badChildren(list))
  }

  function identifierChanged() {
    setDupesConfirmed(false)
    skipCheck.current = false
  }

  // Early duplicate hint when leaving phone / email / Facebook link, before Save.
  async function checkIdentifiers() {
    const f = formRef.current
    if (!f) return
    const get = (k: string) => String(new FormData(f).get(k) ?? '')
    const req = ++dupeRequest.current
    try {
      const found = await checkDuplicates(get('phone'), get('facebook_url'), initial?.id ?? null, get('email'))
      if (req === dupeRequest.current) setDupes(found)
    } catch {
      // Best effort only; Save runs the same check again.
    }
  }

  function focusFirstError(errors: Record<string, string>, kids: Set<number>) {
    const f = formRef.current
    if (!f) return
    const first = f.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (first) { first.focus(); return }
    const name = Object.keys(errors)[0] ?? (kids.size ? 'children' : '')
    f.querySelector<HTMLElement>(`#${name}`)?.focus()
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending) return
    const form = new FormData(e.currentTarget)
    const skipDuplicateCheck = dupesConfirmed || skipCheck.current
    skipCheck.current = false
    setAttempted(true)
    setError('')

    const errors = validate(form)
    const kids = badChildren(children)
    setFieldErrors(errors)
    setChildErrors(kids)
    if (Object.keys(errors).length || kids.size) {
      toast('error', vi.form.fixErrors)
      requestAnimationFrame(() => focusFirstError(errors, kids))
      return
    }

    startTransition(async () => {
      try {
        if (!skipDuplicateCheck) {
          const found = await checkDuplicates(String(form.get('phone') ?? ''), String(form.get('facebook_url') ?? ''), initial?.id ?? null, String(form.get('email') ?? ''))
          if (found.length > 0) {
            setDupes(found)
            setDupesConfirmed(false)
            return
          }
        }
        const result = mode === 'new' ? await createProspect(form) : await saveProspect(initial!.id, form)
        if (!result.ok) {
          setError(result.error)
          setFieldErrors(result.fieldErrors ?? {})
          toast('error', result.error)
          return
        }
        dirtyRef.current = false
        setDirty(false)
        toast('success', mode === 'new' ? vi.form.saved : vi.form.savedEdit)
        if (mode === 'new' && result.value && 'id' in result.value) router.push(`/prospects/${result.value.id}`)
        else onDone?.()
      } catch (e) {
        setError(actionErrorMessage(e)) // what was typed stays in the form
        toast('error', actionErrorMessage(e))
      }
    })
  }

  function cancel() {
    if (dirtyRef.current && !window.confirm(vi.form.leaveConfirm)) return
    dirtyRef.current = false
    if (mode === 'edit') onDone?.()
    else router.push('/prospects')
  }

  const fe = fieldErrors
  const applicants = totalApplicants(hasSpouse, children.map((c) => Number(c.age) || 0))
  const ownerShown = mode === 'new'

  return (
    <form ref={formRef} onSubmit={onSubmit} onChange={onFormChange} noValidate className={`@container flex flex-col ${framed ? 'gap-4' : 'gap-5'}`}>
      <Section icon={UserRound} title={vi.form.sectionContact} hint={vi.form.sectionContactHint} framed={framed}>
        <div className="grid gap-x-5 gap-y-4 @xl:grid-cols-2">
          <Field label={vi.form.fullName} name="full_name" error={fe.full_name} required className="@xl:col-span-2">
            <TextInput name="full_name" error={fe.full_name} maxLength={200} autoComplete="off" placeholder={vi.form.phFullName} defaultValue={v?.full_name} autoFocus={mode === 'new'} />
          </Field>
          <Field label={vi.form.phone} name="phone" error={fe.phone}>
            <TextInput name="phone" error={fe.phone} icon={Phone} type="tel" inputMode="tel" maxLength={40} autoComplete="off" placeholder={vi.form.phPhone} defaultValue={v?.phone ?? ''} onChange={identifierChanged} onBlur={checkIdentifiers} />
          </Field>
          <Field label={vi.form.email} name="email" error={fe.email}>
            <TextInput name="email" error={fe.email} icon={Mail} type="email" inputMode="email" maxLength={200} autoComplete="off" placeholder={vi.form.phEmail} defaultValue={v?.email ?? ''} onChange={identifierChanged} onBlur={checkIdentifiers} />
          </Field>
          <Field label={vi.form.facebookName} name="facebook_name" error={fe.facebook_name}>
            <TextInput name="facebook_name" error={fe.facebook_name} icon={UserRound} maxLength={200} autoComplete="off" placeholder={vi.form.phFacebookName} defaultValue={v?.facebook_name ?? ''} />
          </Field>
          <Field label={vi.form.facebookUrl} name="facebook_url" error={fe.facebook_url}>
            <TextInput name="facebook_url" error={fe.facebook_url} icon={Link2} type="url" inputMode="url" maxLength={500} autoComplete="off" placeholder={vi.form.phFacebookUrl} defaultValue={v?.facebook_url ?? ''} onChange={identifierChanged} onBlur={checkIdentifiers} />
          </Field>
        </div>

        {dupes.length > 0 && !dupesConfirmed && (
          <div role="alert" className="mt-4 flex gap-3 rounded-[10px] border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
            <div className="flex-1">
              <p className="font-medium">{vi.form.duplicate}</p>
              <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                {dupes.map((d) => (
                  <li key={d.id}>
                    <Link href={`/prospects/${d.id}`} target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-amber-950">{d.full_name}</Link>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled={pending}
                className="mt-2 text-sm font-medium text-amber-900 underline underline-offset-2 disabled:opacity-50"
                onClick={() => { setDupesConfirmed(true); skipCheck.current = true; formRef.current?.requestSubmit(); skipCheck.current = false }}
              >
                {vi.form.duplicateConfirm}
              </button>
            </div>
          </div>
        )}
      </Section>

      <Section icon={Megaphone} title={vi.form.sectionSource} hint={vi.form.sectionSourceHint} framed={framed}>
        <div className={`grid gap-x-5 gap-y-4 @xl:grid-cols-2 ${ownerShown ? '@3xl:grid-cols-3' : ''}`}>
          <Field label={vi.form.sourceLong} name="source" error={fe.source}>
            <Select name="source" error={fe.source} icon={Megaphone} defaultValue={v?.source ?? ''}>
              <option value="">{vi.form.none}</option>
              {SOURCES.map((s) => <option key={s} value={s}>{vi.source[s]}</option>)}
            </Select>
          </Field>
          <Field label={vi.form.sourceDetailShort} name="source_detail" error={fe.source_detail}>
            <TextInput name="source_detail" error={fe.source_detail} maxLength={200} placeholder={vi.form.phSourceDetail} defaultValue={v?.source_detail ?? ''} />
          </Field>
          {ownerShown && (
            <Field label={vi.form.owner} name="owner_id" error={fe.owner_id} className="@xl:col-span-2 @3xl:col-span-1">
              <OwnerPicker name="owner_id" team={team} meId={meId} isAdmin={isAdmin} defaultValue={meId ?? ''} onChange={markDirty} />
            </Field>
          )}
        </div>
      </Section>

      <Section icon={Users} title={vi.form.sectionPersonal} hint={vi.form.sectionPersonalHint} framed={framed}>
        {/* Wide: fields left, family right. Narrow: stacked. min-w-0 keeps long rows from pushing the card wider. */}
        <div className="grid gap-5 @4xl:grid-cols-[minmax(0,1fr)_340px] @4xl:items-start">
        <div className="grid min-w-0 gap-x-5 gap-y-4 @xl:grid-cols-2">
          <Field label={vi.form.birthYear} name="birth_year" error={fe.birth_year}>
            <TextInput name="birth_year" error={fe.birth_year} inputMode="numeric" maxLength={4} placeholder={vi.form.phYear} defaultValue={v?.birth_year ?? ''} />
          </Field>
          <Field label={vi.form.residenceCountry} name="residence" error={fe.residence}>
            <Select name="residence" error={fe.residence} icon={Globe} defaultValue={v?.residence ?? ''}>
              <option value="">{vi.form.none}</option>
              {RESIDENCES.map((r) => <option key={r} value={r}>{vi.residence[r]}</option>)}
            </Select>
          </Field>
          <Field label={vi.form.city} name="city" error={fe.city}>
            <TextInput name="city" error={fe.city} icon={MapPin} maxLength={100} placeholder={vi.form.phCity} defaultValue={v?.city ?? ''} />
          </Field>
          <Field label={vi.form.stateRegion} name="state_region" error={fe.state_region}>
            <TextInput name="state_region" error={fe.state_region} icon={MapPin} maxLength={100} placeholder={vi.form.phStateRegion} defaultValue={v?.state_region ?? ''} />
          </Field>
        </div>

        <div role="group" aria-labelledby="family-title" className="min-w-0 rounded-[10px] border border-neutral-200 bg-neutral-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="family-title" className="text-[13px] font-semibold text-neutral-900">{vi.form.family}</h3>
            <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">{vi.form.applicantsTotal(applicants)}</span>
          </div>

          <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-white px-3 py-2.5">
            <span className="text-sm text-neutral-800">{vi.form.spouse}</span>
            <input type="checkbox" name="has_spouse" checked={hasSpouse} onChange={(e) => setHasSpouse(e.target.checked)} className="peer sr-only" />
            <span aria-hidden className="relative h-5 w-9 shrink-0 rounded-full bg-neutral-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-brand-600 peer-checked:after:translate-x-4 peer-focus-visible:ring-3 peer-focus-visible:ring-brand-500/30" />
          </label>

          <div className="mt-4">
            <p id="children" tabIndex={-1} className="mb-2 text-[13px] font-medium text-neutral-700 outline-none">{vi.form.children}</p>
            <input type="hidden" name="children_ages" value={children.map((c) => c.age.trim()).join(',')} />
            {children.length === 0 && <p className="mb-2 text-xs text-neutral-500">{vi.form.noChildren}</p>}
            <ul className="flex flex-col gap-2">
              {children.map((c, i) => {
                const invalid = childErrors.has(c.key)
                const age = Number(c.age)
                return (
                  <li key={c.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-neutral-200 bg-white py-1.5 pl-3 pr-1.5">
                    <UserRound className="size-4 shrink-0 text-neutral-400" aria-hidden />
                    <span className="w-14 shrink-0 text-sm text-neutral-800">{vi.form.child(i + 1)}</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        aria-label={vi.form.childAge(i + 1)}
                        aria-invalid={invalid || undefined}
                        inputMode="numeric"
                        maxLength={2}
                        value={c.age}
                        autoFocus={focusKey === c.key}
                        onChange={(e) => updateChildren(children.map((x) => (x.key === c.key ? { ...x, age: e.target.value.replace(/\D/g, '') } : x)))}
                        className={`h-8 w-16 rounded-lg border bg-white px-2 text-center text-sm outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15 ${invalid ? 'border-red-400' : 'border-neutral-200'}`}
                      />
                      <span className="text-sm text-neutral-500">{vi.form.ageUnit}</span>
                    </div>
                    {c.age !== '' && childAgeValid(c.age) && age >= AGE_OUT_CHECK_FROM && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">{vi.form.ageOutShort}</span>
                    )}
                    {invalid && <span className="text-xs text-red-600">{vi.form.childAgeError}</span>}
                    <button
                      type="button"
                      aria-label={vi.form.removeChild(i + 1)}
                      onClick={() => updateChildren(children.filter((x) => x.key !== c.key))}
                      className="ml-auto flex size-8 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </li>
                )
              })}
            </ul>
            {children.length < MAX_CHILDREN && (
              <button
                type="button"
                onClick={() => {
                  const key = nextKey.current++
                  setFocusKey(key)
                  updateChildren([...children, { key, age: '' }])
                }}
                className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-brand-300 text-sm font-medium text-brand-700 transition-colors hover:border-brand-400 hover:bg-brand-50"
              >
                <Plus className="size-4" aria-hidden /> {vi.form.addChild}
              </button>
            )}
          </div>
        </div>
        </div>
      </Section>

      <Section icon={NotebookPen} title={vi.form.sectionNotes} hint={vi.form.sectionNotesHint} framed={framed}>
        <Field label={vi.form.notes} name="notes" error={fe.notes}>
          <textarea
            id="notes"
            name="notes"
            rows={5}
            maxLength={10000}
            placeholder={vi.form.phNotes}
            defaultValue={v?.notes ?? ''}
            aria-invalid={fe.notes ? true : undefined}
            className={`min-h-32 w-full resize-y rounded-[10px] border bg-white px-3 py-2.5 text-sm leading-6 outline-none transition-colors placeholder:text-neutral-400 focus:ring-3 ${fe.notes ? bad : ok}`}
          />
        </Field>
      </Section>

      {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}

      <div
        className={
          framed
            ? 'sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-10 flex items-center gap-3 rounded-xl border border-neutral-200 bg-white/95 px-4 py-3 shadow-[0_-4px_16px_rgb(0_0_0/0.04)] backdrop-blur md:bottom-4'
            : 'flex items-center gap-3 border-t border-neutral-100 pt-4'
        }
      >
        <p className="hidden flex-1 text-xs text-neutral-500 sm:block">
          {dirty ? <span className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-amber-500" />{vi.form.unsaved}</span> : vi.form.requiredHint}
        </p>
        <div className="flex flex-1 gap-2 sm:flex-none">
          <Button type="button" variant="outline" disabled={pending} onClick={cancel} className="h-10 flex-1 rounded-[10px] px-5 sm:flex-none">
            {vi.form.cancel}
          </Button>
          <Button type="submit" disabled={pending} aria-busy={pending} className="h-10 flex-[2] rounded-[10px] bg-brand-600 px-5 text-white hover:bg-brand-700 sm:flex-none">
            {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            {pending ? vi.form.saving : mode === 'new' ? vi.form.saveCustomer : vi.form.save}
          </Button>
        </div>
      </div>
    </form>
  )
}
