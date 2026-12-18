// apps/crm/src/components/prospects/detail/CustomerFamilyCard.tsx
'use client'

import { useRef } from 'react'
import { CalendarDays, Globe, MapPin, Plus, TriangleAlert, Trash2, UserRound, Users } from 'lucide-react'
import { ageFromBirthYear, childAge, isMinorAgeOutCheck, totalApplicants } from '@/lib/crm/family'
import { formatDob } from '@/lib/crm/edits'
import { RESIDENCES } from '@/lib/crm/stages'
import type { ChildEntry, Prospect } from '@/lib/crm/types'
import { Select, TextInput } from '../FormControls'
import { EditRow, FormError, InfoRow, InlineEditActions, SectionCard, useSectionEdit } from './InlineEdit'
import { vi } from '@/i18n/vi'

const MAX_CHILDREN = 15 // same cap as parseChildren and the 045 CHECK

type ChildDraft = { key: number; name: string; dob: string; age: string; byAge: boolean }
type Draft = { birth_year: string; residence: string; city: string; state_region: string; has_spouse: boolean; children: ChildDraft[] }

const fromProspect = (p: Prospect): Draft => ({
  birth_year: p.birth_year?.toString() ?? '',
  residence: p.residence ?? '',
  city: p.city ?? '',
  state_region: p.state_region ?? '',
  has_spouse: p.has_spouse,
  children: p.children.map((c, i) => ({ key: i, name: c.name ?? '', dob: c.dob ?? '', age: c.age?.toString() ?? '', byAge: !c.dob && c.age !== null })),
})

/** What gets posted; also the dirty check, so a key-only difference never counts. */
const toForm = (d: Draft) => ({
  birth_year: d.birth_year.trim(),
  residence: d.residence,
  city: d.city.trim(),
  state_region: d.state_region.trim(),
  has_spouse: d.has_spouse ? 'true' : 'false',
  children: JSON.stringify(d.children.map((c) => ({ name: c.name.trim(), dob: c.byAge ? '' : c.dob, age: c.byAge ? c.age.trim() : '' }))),
})

const draftChild = (c: ChildDraft): ChildEntry => ({
  name: c.name.trim() || null,
  dob: !c.byAge && c.dob ? c.dob : null,
  age: c.byAge && /^\d{1,2}$/.test(c.age.trim()) ? Number(c.age) : null,
})

function CspaPill() {
  return <span className="shrink-0 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">{vi.inline.cspa}</span>
}

/**
 * Section C — expandable edit: personal fields, spouse toggle, one row per child
 * (name optional, date of birth preferred, age only when the date is unknown).
 * The age-out line is a reminder to check, never a decision on eligibility.
 */
export function CustomerFamilyCard({ prospect: p, readOnly, today }: { prospect: Prospect; readOnly: boolean; today: string }) {
  const s = useSectionEdit(p.id, 'family', () => fromProspect(p), toForm)
  const nextKey = useRef(1000)

  if (s.editing) {
    const d = s.draft
    const kids = d.children
    const setKids = (children: ChildDraft[]) => {
      s.setDraft((x) => ({ ...x, children }))
      if (Object.keys(s.fieldErrors).some((k) => k.startsWith('children'))) {
        s.setFieldErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith('children'))))
      }
    }
    const patchKid = (key: number, patch: Partial<ChildDraft>) => setKids(kids.map((c) => (c.key === key ? { ...c, ...patch } : c)))
    const applicants = totalApplicants(d.has_spouse, kids.map(() => 0))
    return (
      <SectionCard icon={Users} title={vi.inline.familyTitle} canEdit editing onEdit={s.open} onClose={s.cancel}>
        <div onKeyDown={(e) => { if (e.key === 'Escape') s.cancel() }}>
          <div className="grid gap-x-4 @sm:grid-cols-2">
            <EditRow label={vi.form.birthYear} htmlFor="family-birth_year" stacked error={s.fieldErrors.birth_year}>
              <TextInput name="family-birth_year" error={s.fieldErrors.birth_year} inputMode="numeric" maxLength={4} placeholder={vi.form.phYear} value={d.birth_year} onChange={(e) => s.set('birth_year', e.target.value.replace(/\D/g, ''))} autoFocus />
            </EditRow>
            <EditRow label={vi.inline.residence} htmlFor="family-residence" stacked error={s.fieldErrors.residence}>
              <Select name="family-residence" error={s.fieldErrors.residence} icon={Globe} value={d.residence} onChange={(e) => s.set('residence', e.target.value)}>
                <option value="">{vi.form.none}</option>
                {RESIDENCES.map((r) => <option key={r} value={r}>{vi.residence[r]}</option>)}
              </Select>
            </EditRow>
            <EditRow label={vi.form.city} htmlFor="family-city" stacked error={s.fieldErrors.city}>
              <TextInput name="family-city" error={s.fieldErrors.city} icon={MapPin} maxLength={100} placeholder={vi.form.phCity} value={d.city} onChange={(e) => s.set('city', e.target.value)} />
            </EditRow>
            <EditRow label={vi.inline.state} htmlFor="family-state_region" stacked error={s.fieldErrors.state_region}>
              <TextInput name="family-state_region" error={s.fieldErrors.state_region} icon={MapPin} maxLength={100} placeholder={vi.form.phStateRegion} value={d.state_region} onChange={(e) => s.set('state_region', e.target.value)} />
            </EditRow>
          </div>

          <div className="mt-3 rounded-[10px] border border-neutral-200 bg-neutral-50/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-3 text-sm text-neutral-800">
                <input type="checkbox" checked={d.has_spouse} onChange={(e) => s.set('has_spouse', e.target.checked)} className="peer sr-only" />
                <span aria-hidden className="relative h-5 w-9 shrink-0 rounded-full bg-neutral-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-brand-600 peer-checked:after:translate-x-4 peer-focus-visible:ring-3 peer-focus-visible:ring-brand-500/30" />
                {vi.inline.spouse}
              </label>
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">{vi.form.applicantsTotal(applicants)}</span>
            </div>

            <p className="mb-2 mt-4 text-[13px] font-semibold text-neutral-900">{vi.inline.childrenList(kids.length)}</p>
            {kids.length === 0 && <p className="mb-2 text-xs text-neutral-500">{vi.form.noChildren}</p>}
            <ul className="flex flex-col gap-2">
              {kids.map((c, i) => {
                const err = s.fieldErrors[`children.${i}`]
                const age = childAge(draftChild(c), today)
                return (
                  <li key={c.key} className={`rounded-lg border bg-white p-2 ${err ? 'border-red-300' : 'border-neutral-200'}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <UserRound className="size-4 shrink-0 text-neutral-400" aria-hidden />
                      <input
                        aria-label={vi.inline.childName(i + 1)}
                        value={c.name}
                        maxLength={100}
                        placeholder={vi.inline.child(i + 1)}
                        onChange={(e) => patchKid(c.key, { name: e.target.value })}
                        className="h-8 min-w-0 flex-1 basis-28 rounded-lg border border-neutral-200 px-2 text-sm outline-none placeholder:text-neutral-500 focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15"
                      />
                      {c.byAge ? (
                        <span className="flex items-center gap-1.5">
                          <input
                            aria-label={vi.inline.childAge(i + 1)}
                            aria-invalid={err ? true : undefined}
                            inputMode="numeric"
                            maxLength={2}
                            value={c.age}
                            onChange={(e) => patchKid(c.key, { age: e.target.value.replace(/\D/g, '') })}
                            className="h-8 w-14 rounded-lg border border-neutral-200 px-2 text-center text-sm outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15"
                          />
                          <span className="text-sm text-neutral-500">{vi.form.ageUnit}</span>
                        </span>
                      ) : (
                        <span className="relative">
                          <CalendarDays className="pointer-events-none absolute left-2 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
                          <input
                            type="date"
                            aria-label={vi.inline.childDob(i + 1)}
                            aria-invalid={err ? true : undefined}
                            value={c.dob}
                            max={today}
                            onChange={(e) => patchKid(c.key, { dob: e.target.value })}
                            className="h-8 w-40 rounded-lg border border-neutral-200 pl-8 pr-2 text-sm outline-none focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15"
                          />
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={vi.form.removeChild(i + 1)}
                        onClick={() => setKids(kids.filter((x) => x.key !== c.key))}
                        className="ml-auto flex size-8 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 pl-6 text-xs">
                      <button type="button" onClick={() => patchKid(c.key, { byAge: !c.byAge })} className="text-brand-700 hover:text-brand-900 hover:underline">
                        {c.byAge ? vi.inline.useDob : vi.inline.useAge}
                      </button>
                      {c.byAge && <span className="text-neutral-500">{vi.inline.manualHint}</span>}
                      <span className="ml-auto flex items-center gap-2">
                        {!c.byAge && age !== null && age >= 0 && <span className="text-neutral-500">{vi.inline.ageYears(age)}</span>}
                        {age !== null && age >= 0 && isMinorAgeOutCheck(age) && <CspaPill />}
                      </span>
                    </div>
                    {err && <p className="mt-1 pl-6 text-xs text-red-600">{err}</p>}
                  </li>
                )
              })}
            </ul>
            {s.fieldErrors.children && <p className="mt-1 text-xs text-red-600">{s.fieldErrors.children}</p>}
            {kids.length < MAX_CHILDREN && (
              <button
                type="button"
                onClick={() => setKids([...kids, { key: nextKey.current++, name: '', dob: '', age: '', byAge: false }])}
                className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-brand-300 text-sm font-medium text-brand-700 transition-colors hover:border-brand-400 hover:bg-brand-50"
              >
                <Plus className="size-4" aria-hidden /> {vi.form.addChild}
              </button>
            )}
          </div>
        </div>
        <FormError message={s.error} />
        <InlineEditActions pending={s.pending} dirty={s.dirty} onCancel={s.cancel} onSave={() => s.save()} />
      </SectionCard>
    )
  }

  const birthAge = ageFromBirthYear(p.birth_year, new Date(`${today}T12:00:00Z`))
  const total = totalApplicants(p.has_spouse, p.children.map(() => 0))
  const label = (c: ChildEntry, i: number) => c.name ?? vi.inline.child(i + 1)
  const warnings = p.children
    .map((c, i) => ({ who: label(c, i), age: childAge(c, today) }))
    .filter((x): x is { who: string; age: number } => x.age !== null && isMinorAgeOutCheck(x.age))

  return (
    <SectionCard icon={Users} title={vi.inline.familyTitle} canEdit={!readOnly} editing={false} onEdit={s.open} onClose={s.cancel}>
      <dl>
        <InfoRow label={vi.form.birthYear} value={p.birth_year && `${p.birth_year} (${vi.inline.ageYears(birthAge!)})`} />
        <InfoRow label={vi.inline.residence} value={p.residence && vi.residence[p.residence]} />
        <InfoRow label={vi.form.city} value={p.city} />
        <InfoRow label={vi.inline.state} value={p.state_region} />
        <InfoRow label={vi.inline.spouse} value={p.has_spouse ? vi.inline.yes : vi.inline.no} />
        <InfoRow label={vi.inline.dependents} value={p.children.length ? vi.inline.people(p.children.length) : vi.inline.no} />
      </dl>

      {warnings.length > 0 && (
        <div className="mt-2 flex flex-col gap-1.5">
          {warnings.map((w, i) => (
            <p key={i} className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {vi.inline.ageOutWarn(w.who, w.age)}
            </p>
          ))}
          <p className="text-xs text-neutral-500">{vi.inline.ageOutHint}</p>
        </div>
      )}

      {(p.has_spouse || p.children.length > 0) && (
        <div className="mt-3">
          <p className="mb-1.5 text-[13px] font-semibold text-neutral-900">{vi.inline.members(total)}</p>
          <ul className="rounded-lg border border-neutral-200">
            {p.has_spouse && (
              <li className="grid min-h-10 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-neutral-100 px-3 text-sm last:border-b-0">
                <span className="flex items-center gap-2"><UserRound className="size-4 text-neutral-400" aria-hidden /> {vi.inline.spouseRow}</span>
                <span className="text-xs text-neutral-500">{vi.inline.accompany}</span>
              </li>
            )}
            {p.children.map((c, i) => {
              const age = childAge(c, today)
              return (
                <li key={i} className="grid min-h-10 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-neutral-100 px-3 py-1.5 text-sm last:border-b-0">
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                    <UserRound className="size-4 shrink-0 text-neutral-400" aria-hidden />
                    <span className="truncate">{label(c, i)}</span>
                    {age !== null && <span className="text-neutral-700">· {vi.inline.ageYears(age)}</span>}
                    {c.dob ? (
                      <span className="text-xs text-neutral-500">({formatDob(c.dob)})</span>
                    ) : (
                      <span className="text-xs italic text-neutral-500" title={vi.inline.manualHint}>({vi.inline.manual})</span>
                    )}
                  </span>
                  {age !== null && isMinorAgeOutCheck(age) ? <CspaPill /> : <span />}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </SectionCard>
  )
}
