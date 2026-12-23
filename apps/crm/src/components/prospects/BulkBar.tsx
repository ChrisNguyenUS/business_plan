'use client'

import { useState, useTransition } from 'react'
import { X } from 'lucide-react'
import { bulkUpdateProspects } from '@/actions/prospects'
import { toast } from '@/components/ui/toaster'
import { actionErrorMessage } from '@/lib/crm/action-error'
import { BULK_FIELDS, BULK_LIMIT, type BulkField } from '@/lib/crm/bulk'
import { PICKABLE_SOURCES, SERVICES } from '@/lib/crm/stages'
import { memberLabel } from '@/lib/crm/team'
import type { TeamMember } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const select = 'h-10 min-w-0 rounded-[10px] border border-neutral-200 bg-white px-3 text-sm text-neutral-800 hover:border-neutral-300 disabled:opacity-50'
const primary = 'h-10 rounded-[10px] bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-40'
const quiet = 'h-10 rounded-[10px] px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50'

/** Select has no empty owner id to tell "not chosen yet" from "Chưa phân công", so nobody gets its own key. */
const NOBODY = 'none'

function optionsOf(field: BulkField, team: TeamMember[]): { value: string; label: string }[] {
  if (field === 'source') return PICKABLE_SOURCES.map((s) => ({ value: s, label: vi.source[s] }))
  if (field === 'service') return SERVICES.map((s) => ({ value: s, label: vi.service[s] }))
  return [...team.map((m) => ({ value: m.id, label: memberLabel(m) })), { value: NOBODY, label: vi.team.unassigned }]
}

/** Stays at the bottom of the screen while customers are being picked. Two steps: choose the change, then confirm it. */
export function BulkBar({ ids, total, team, onSelectAll, onClear, onExit }: {
  ids: string[]; total: number; team: TeamMember[]; onSelectAll: () => void; onClear: () => void; onExit: () => void
}) {
  const t = vi.bulk
  const [field, setField] = useState<BulkField>('owner_id')
  const [value, setValue] = useState('')
  // The exact selection being confirmed: picking another customer takes the question back.
  const [asked, setAsked] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const options = optionsOf(field, team)
  const label = options.find((o) => o.value === value)?.label ?? ''
  const key = ids.join()
  const confirming = asked === key && ids.length > 0
  const tooMany = ids.length > BULK_LIMIT

  function apply() {
    startTransition(async () => {
      setError('')
      try {
        const r = await bulkUpdateProspects(ids, field, value === NOBODY ? '' : value)
        setAsked(null)
        if (!r.ok) return setError(r.error)
        toast('success', t.done(r.value.changed))
        setValue('')
        onClear()
      } catch (e) {
        setError(actionErrorMessage(e))
      }
    })
  }

  return (
    <section aria-label={t.title} className="sticky bottom-20 z-10 flex flex-col gap-2 rounded-xl border border-brand-200 bg-white p-3 shadow-lg md:bottom-4">
      <div className="flex flex-wrap items-center gap-2">
        <p aria-live="polite" className="text-sm font-semibold text-neutral-900">{t.selected(ids.length)}</p>
        {ids.length < total && <button type="button" disabled={pending} onClick={onSelectAll} className="min-h-10 px-1 text-sm font-medium text-brand-700 hover:underline">{t.selectAll(total)}</button>}
        {ids.length > 0 && <button type="button" disabled={pending} onClick={onClear} className="min-h-10 px-1 text-sm text-neutral-600 hover:underline">{t.clear}</button>}
        <button type="button" aria-label={t.exit} disabled={pending} onClick={onExit} className="ml-auto flex size-10 items-center justify-center rounded-[10px] text-neutral-500 hover:bg-neutral-100"><X className="size-4" aria-hidden /></button>
      </div>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 basis-full text-sm text-neutral-800 md:flex-1 md:basis-0">{t.ask(ids.length, t.field[field], label)}</p>
          <button type="button" disabled={pending} onClick={apply} className={primary}>{pending ? t.saving : t.confirm}</button>
          <button type="button" disabled={pending} onClick={() => setAsked(null)} className={quiet}>{vi.form.cancel}</button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 md:flex md:items-center">
          <select aria-label={t.fieldLabel} value={field} onChange={(e) => { setField(e.target.value as BulkField); setValue(''); setError('') }} className={select}>
            {BULK_FIELDS.map((f) => <option key={f} value={f}>{t.change(t.field[f])}</option>)}
          </select>
          <select aria-label={t.field[field]} value={value} onChange={(e) => { setValue(e.target.value); setError('') }} className={select}>
            <option value="" disabled>{t.pickValue}</option>
            {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button type="button" disabled={!value || ids.length === 0 || tooMany} onClick={() => setAsked(key)} className={`${primary} col-span-2`}>{t.apply}</button>
        </div>
      )}
      {(error || tooMany) && <p role="alert" className="text-sm text-red-700">{error || t.tooMany(BULK_LIMIT)}</p>}
    </section>
  )
}
