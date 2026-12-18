'use client'

import { useState, useTransition } from 'react'
import { Plus, X } from 'lucide-react'
import { convertProspect } from '@/actions/convert'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import type { ConvertResult, Prospect } from '@/lib/crm/types'
import { MAX_DEPENDENTS } from '@/lib/crm/validate'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'

const field = 'min-h-11 w-full rounded-md border bg-white px-3 text-base'

type DepRow = { key: number; relation: 'spouse' | 'child'; first_name: string; middle_name: string; last_name: string; dob: string }

// No guessing Họ/Tên from full_name: names go into legal records (EB-3), and
// compound or reversed names are common. The sale types both, seeing full_name.
export function ConvertDialog({ prospect, open, onOpenChange, onConverted }: { prospect: Prospect; open: boolean; onOpenChange: (o: boolean) => void; onConverted: (r: ConvertResult) => void }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [deps, setDeps] = useState<DepRow[]>([])
  const [nextKey, setNextKey] = useState(0)
  const hasSpouseRow = deps.some((d) => d.relation === 'spouse')
  const add = (relation: DepRow['relation']) => {
    setDeps((d) => [...d, { key: nextKey, relation, first_name: '', middle_name: '', last_name: '', dob: '' }])
    setNextKey((k) => k + 1)
  }
  const patch = (key: number, p: Partial<DepRow>) => setDeps((d) => d.map((r) => (r.key === key ? { ...r, ...p } : r)))
  const err = (i: number, f: string) => fieldErrors[`dep_${i}_${f}`]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={vi.convert.title} className="max-h-[90dvh] max-w-md overflow-y-auto">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            form.set('dependents', JSON.stringify(deps.map((d) => ({ relation: d.relation, first_name: d.first_name, middle_name: d.middle_name, last_name: d.last_name, dob: d.dob }))))
            startTransition(async () => {
              setError('')
              setFieldErrors({})
              try {
                const r = await convertProspect(prospect.id, form)
                if (!r.ok) {
                  setError(r.error)
                  setFieldErrors(r.fieldErrors ?? {})
                  return
                }
                onConverted(r.value)
                onOpenChange(false)
              } catch (e) {
                setError(actionErrorMessage(e))
              }
            })
          }}
        >
          <p className="text-sm text-neutral-600">{vi.convert.help}</p>
          <p className="text-sm font-semibold">{vi.convert.applicant}</p>
          <p className="rounded-md bg-neutral-50 p-2 text-sm">{vi.convert.fullNameHint(prospect.full_name)}</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.convert.lastName} *
              <input name="last_name" required maxLength={100} autoComplete="off" className={field} />
              {fieldErrors.last_name && <span className="text-xs text-red-600">{fieldErrors.last_name}</span>}
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.convert.firstName} *
              <input name="first_name" required maxLength={100} autoComplete="off" className={field} />
              {fieldErrors.first_name && <span className="text-xs text-red-600">{fieldErrors.first_name}</span>}
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.convert.dob} *
            <input type="date" name="dob" required min="1900-01-01" className={field} />
            {fieldErrors.dob && <span className="text-xs text-red-600">{fieldErrors.dob}</span>}
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.convert.path} *
            <select name="path" defaultValue={prospect.residence === 'us' ? 'us_aos' : 'vn_consular'} className={field}>
              <option value="vn_consular">{vi.convert.vn_consular}</option>
              <option value="us_aos">{vi.convert.us_aos}</option>
            </select>
          </label>
          <div role="group" aria-label={vi.convert.family} className="flex flex-col gap-2 border-t pt-3">
            <p className="text-sm font-semibold">{vi.convert.family}</p>
            <p className="text-xs text-neutral-500">{vi.convert.familyOptional} {vi.convert.familyFromCrm(prospect.has_spouse, prospect.children_ages)}</p>
            {deps.map((d, i) => (
              <div key={d.key} className="flex flex-col gap-2 rounded-lg border bg-neutral-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{d.relation === 'spouse' ? vi.convert.spouse : vi.convert.child}</span>
                  <button type="button" onClick={() => setDeps((x) => x.filter((r) => r.key !== d.key))} aria-label={vi.convert.remove} title={vi.convert.remove}
                    className="grid size-8 place-items-center rounded-md text-neutral-500 hover:bg-neutral-200">
                    <X className="size-4" aria-hidden />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-xs font-medium">
                    {vi.convert.lastName} *
                    <input value={d.last_name} onChange={(e) => patch(d.key, { last_name: e.target.value })} required maxLength={60} autoComplete="off" className={field} />
                    {err(i, 'last_name') && <span className="text-xs text-red-600">{err(i, 'last_name')}</span>}
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium">
                    {vi.convert.firstName} *
                    <input value={d.first_name} onChange={(e) => patch(d.key, { first_name: e.target.value })} required maxLength={60} autoComplete="off" className={field} />
                    {err(i, 'first_name') && <span className="text-xs text-red-600">{err(i, 'first_name')}</span>}
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium">
                    {vi.convert.middleName}
                    <input value={d.middle_name} onChange={(e) => patch(d.key, { middle_name: e.target.value })} maxLength={60} autoComplete="off" className={field} />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium">
                    {vi.convert.dob}
                    <input type="date" value={d.dob} onChange={(e) => patch(d.key, { dob: e.target.value })} min="1900-01-01" className={field} />
                    {err(i, 'dob') && <span className="text-xs text-red-600">{err(i, 'dob')}</span>}
                  </label>
                </div>
              </div>
            ))}
            {fieldErrors.dependents && <span className="text-xs text-red-600">{fieldErrors.dependents}</span>}
            {deps.length < MAX_DEPENDENTS && (
              <div className="flex flex-wrap gap-2">
                {!hasSpouseRow && (
                  <button type="button" onClick={() => add('spouse')} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border bg-white px-3 text-sm font-medium hover:bg-neutral-50">
                    <Plus className="size-4" aria-hidden />{vi.convert.addSpouse}
                  </button>
                )}
                <button type="button" onClick={() => add('child')} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border bg-white px-3 text-sm font-medium hover:bg-neutral-50">
                  <Plus className="size-4" aria-hidden />{vi.convert.addChild}
                </button>
              </div>
            )}
          </div>
          <p className="rounded-md bg-sky-50 p-3 text-sm text-sky-900">{vi.convert.info}</p>
          {error && <p className="text-sm font-medium text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => onOpenChange(false)} className="min-h-11 rounded-md border bg-white px-4 text-sm font-medium">{vi.form.cancel}</button>
            <button type="submit" disabled={pending} className="min-h-11 rounded-md bg-brand-600 px-4 text-sm font-medium text-white disabled:opacity-60">
              {pending ? vi.form.saving : vi.convert.title}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
