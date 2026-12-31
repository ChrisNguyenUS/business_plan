'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useState, useTransition } from 'react'
import type { LucideIcon } from 'lucide-react'
import { BriefcaseBusiness as Briefcase, CalendarRange, Check, ChevronDown, Info, Layers, Megaphone, Phone, PhoneCall, RotateCcw, Search, SlidersHorizontal, UserRound, X } from 'lucide-react'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { TEMP_DOT } from './LastContactCell'
import { SERVICES, PICKABLE_SOURCES, STAGES } from '@/lib/crm/stages'
import { CALL_STATUSES } from '@/lib/crm/calls'
import { TEMPERATURES } from '@/lib/crm/list'
import type { Temperature } from '@/lib/crm/last-contact'
import { memberLabel } from '@/lib/crm/team'
import type { TeamMember } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const SELECT_KEYS = ['stage', 'source', 'service', 'owner', 'phone', 'call'] as const
const URL_KEYS = [...SELECT_KEYS, 'from'] as const

function FilterSelect({ id, label, icon: Icon, value, onChange, children, big = false }: { id: string; label: string; icon: LucideIcon; value: string; onChange: (v: string) => void; children: React.ReactNode; big?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={big ? 'text-sm font-medium text-neutral-800' : 'text-xs font-medium text-neutral-600'}>{label}</label>
      <div className="relative">
        <Icon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full appearance-none rounded-[10px] border bg-white pl-9 pr-8 outline-none transition-colors hover:border-neutral-300 focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15 ${big ? 'h-12 text-base' : 'h-10 text-sm'} ${value ? 'border-brand-300 text-brand-800' : 'border-neutral-200 text-neutral-800'}`}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
      </div>
    </div>
  )
}

/** Multi-pick lead temperature (green / yellow / orange / red / gray). */
function TempChips({ value, onChange, big = false }: { value: readonly Temperature[]; onChange: (t: Temperature[]) => void; big?: boolean }) {
  const toggle = (t: Temperature) => onChange(TEMPERATURES.filter((x) => (x === t ? !value.includes(t) : value.includes(x))))
  return (
    <div role="group" aria-label={vi.list.tempFilter} className="flex flex-wrap gap-2">
      {TEMPERATURES.map((t) => {
        const on = value.includes(t)
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            onClick={() => toggle(t)}
            className={`inline-flex items-center gap-2 rounded-[10px] border px-3 font-medium transition-colors ${big ? 'min-h-11 text-sm' : 'min-h-9 text-xs'} ${
              on ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
            }`}
          >
            {on ? <Check className="size-4 text-brand-700" aria-hidden /> : <span className={`size-2 rounded-full ${TEMP_DOT[t]}`} aria-hidden />}
            {vi.lastContact.level[t]}
          </button>
        )
      })}
    </div>
  )
}

type Draft = Record<(typeof SELECT_KEYS)[number], string> & { temps: Temperature[] }
const EMPTY: Draft = { stage: '', source: '', service: '', owner: '', phone: '', call: '', temps: [] }

/**
 * Search (browser only, never in the URL) + stage / source / owner / phone / call result (keys and uuids in the URL) + lead temperature.
 * Phones: one row (search + "Bộ lọc" button with a count); the filters open in a bottom sheet and apply together.
 * Wider screens: the filter card as before. Both read and write the same URL / state, so switching keeps them.
 * `defaultOwner` = what no `owner` in the URL means (sales: 'me'); "Tất cả" is then written as owner=all.
 */
export function ProspectFilters({ team, q, onQ, onFiltersChange, onClear, anyActive, defaultOwner, temps, onTemps, isAdmin }: {
  team: TeamMember[]; q: string; onQ: (q: string) => void; onFiltersChange: () => void; onClear: () => void; anyActive: boolean
  defaultOwner: 'me' | null; temps: Temperature[]; onTemps: (t: Temperature[]) => void; isAdmin: boolean
}) {
  const router = useRouter()
  const sp = useSearchParams()
  const [, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>(EMPTY)

  const from = sp.get('from')
  const to = sp.get('to')
  const dmy = (iso: string) => iso.split('-').reverse().join('/')
  const allOwners = defaultOwner ? 'all' : ''
  // Staff never get a service filter: the page pins them to EB-3 whatever the URL says.
  const current: Draft = { stage: sp.get('stage') ?? '', source: sp.get('source') ?? '', service: isAdmin ? sp.get('service') ?? '' : '', owner: sp.get('owner') ?? defaultOwner ?? '', phone: sp.get('phone') ?? '', call: sp.get('call') ?? '', temps }
  const countOf = (d: Draft) => [d.stage, d.source, d.service, d.owner && d.owner !== 'all' ? d.owner : '', d.phone, d.call, d.temps.length ? 'temp' : ''].filter(Boolean).length + (from ? 1 : 0)
  const active = countOf(current)

  /** The temperature list lives in the browser too; written here so a router.replace never drops it. */
  function go(next: URLSearchParams, t: readonly Temperature[] = temps) {
    if (t.length) next.set('temp', t.join(','))
    else next.delete('temp')
    onFiltersChange()
    startTransition(() => router.replace(`/prospects${next.size ? `?${next}` : ''}`, { scroll: false }))
  }

  function set(key: string, value: string) {
    const next = new URLSearchParams(sp.toString())
    if (value) next.set(key, value)
    else next.delete(key)
    if (key === 'from') next.delete('to')
    go(next)
  }

  function clear() {
    onClear()
    onTemps([])
    if (URL_KEYS.some((k) => sp.get(k))) startTransition(() => router.replace('/prospects', { scroll: false }))
  }

  function openSheet() {
    setDraft(current)
    setOpen(true)
  }

  function apply() {
    const next = new URLSearchParams(sp.toString())
    for (const k of SELECT_KEYS) {
      const v = draft[k]
      if (v && !(k === 'owner' && v === (defaultOwner ?? ''))) next.set(k, v)
      else next.delete(k)
    }
    onTemps(draft.temps)
    go(next, draft.temps)
    setOpen(false)
  }

  const ownerOptions = (
    <>
      <option value={allOwners}>{vi.list.all}</option>
      <option value="me">{vi.list.me}</option>
      <option value="none">{vi.list.noOwner}</option>
      {team.map((m) => <option key={m.id} value={m.id}>{memberLabel(m)}</option>)}
    </>
  )
  const stageOptions = (
    <>
      <option value="">{vi.list.openStages}</option>
      {STAGES.map((s) => <option key={s} value={s}>{vi.stage[s]}</option>)}
    </>
  )
  const sourceOptions = (
    <>
      <option value="">{vi.list.all}</option>
      {PICKABLE_SOURCES.map((s) => <option key={s} value={s}>{vi.source[s]}</option>)}
    </>
  )
  const serviceOptions = (
    <>
      <option value="">{vi.list.all}</option>
      {SERVICES.map((s) => <option key={s} value={s}>{vi.service[s]}</option>)}
    </>
  )

  const phoneOptions = (
    <>
      <option value="">{vi.list.all}</option>
      <option value="yes">{vi.list.phone.yes}</option>
      <option value="no">{vi.list.phone.no}</option>
    </>
  )
  const callOptions = (
    <>
      <option value="">{vi.list.all}</option>
      {CALL_STATUSES.map((s) => <option key={s} value={s}>{vi.list.call[s]}</option>)}
    </>
  )

  const search = (
    <div className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
      <input
        type="search"
        value={q}
        onChange={(e) => onQ(e.target.value)}
        placeholder={vi.list.search}
        aria-label={vi.list.search}
        autoComplete="off"
        className="h-11 w-full rounded-[10px] border border-neutral-200 bg-white pl-9 pr-3 text-base outline-none transition-colors placeholder:text-neutral-400 hover:border-neutral-300 focus:border-brand-500 focus:ring-3 focus:ring-brand-500/15 md:text-sm"
      />
    </div>
  )

  return (
    <>
      {/* Phones and tablets */}
      <div className="flex items-center gap-2 lg:hidden">
        {search}
        <button
          type="button"
          onClick={openSheet}
          aria-label={`${vi.list.filterButton}: ${vi.list.activeFilters(active)}`}
          className={`flex h-11 shrink-0 items-center gap-2 rounded-[10px] border px-3.5 text-sm font-medium transition-colors ${active ? 'border-brand-200 bg-brand-50 text-brand-800' : 'border-neutral-200 bg-white text-neutral-700'}`}
        >
          <SlidersHorizontal className="size-4" aria-hidden />
          {vi.list.filterButton}
          {active > 0 && <span className="flex size-5 items-center justify-center rounded-full bg-brand-700 text-xs tabular-nums text-white">{active}</span>}
        </button>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[88dvh] gap-0 rounded-t-2xl lg:hidden">
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-neutral-300" aria-hidden />
          <div className="px-5 pb-2 pt-3">
            <SheetTitle className="text-lg font-semibold">{vi.list.filterTitle}</SheetTitle>
          </div>
          <div className="flex flex-col gap-4 overflow-y-auto px-5 pb-4">
            <FilterSelect big id="s-stage" label={vi.list.stageFilter} icon={Layers} value={draft.stage} onChange={(v) => setDraft({ ...draft, stage: v })}>{stageOptions}</FilterSelect>
            <FilterSelect big id="s-source" label={vi.list.sourceFilter} icon={Megaphone} value={draft.source} onChange={(v) => setDraft({ ...draft, source: v })}>{sourceOptions}</FilterSelect>
            {isAdmin && <FilterSelect big id="s-service" label={vi.list.serviceFilter} icon={Briefcase} value={draft.service} onChange={(v) => setDraft({ ...draft, service: v })}>{serviceOptions}</FilterSelect>}
            <FilterSelect big id="s-owner" label={vi.list.owner} icon={UserRound} value={draft.owner} onChange={(v) => setDraft({ ...draft, owner: v })}>{ownerOptions}</FilterSelect>
            <div className="grid grid-cols-[2fr_3fr] gap-3">
              <FilterSelect big id="s-phone" label={vi.list.phoneFilter} icon={Phone} value={draft.phone} onChange={(v) => setDraft({ ...draft, phone: v })}>{phoneOptions}</FilterSelect>
              <FilterSelect big id="s-call" label={vi.list.callFilter} icon={PhoneCall} value={draft.call} onChange={(v) => setDraft({ ...draft, call: v })}>{callOptions}</FilterSelect>
            </div>
            <div className="flex flex-col gap-2">
              <span className="flex items-center gap-1.5 text-sm font-medium text-neutral-800">
                {vi.list.tempFilter}
                <Info className="size-4 text-neutral-400" aria-hidden />
                <span className="sr-only">{vi.lastContact.legendHint}</span>
              </span>
              <TempChips big value={draft.temps} onChange={(t) => setDraft({ ...draft, temps: t })} />
            </div>
          </div>
          <div className="grid grid-cols-[2fr_3fr] gap-3 border-t border-neutral-100 bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
            <button
              type="button"
              onClick={() => setDraft({ ...EMPTY, owner: defaultOwner ?? '' })}
              className="flex min-h-12 items-center justify-center rounded-[10px] border border-neutral-200 bg-white text-sm font-medium text-neutral-800 active:bg-neutral-50"
            >
              {vi.list.clearAll}
            </button>
            <button type="button" onClick={apply} className="flex min-h-12 items-center justify-center rounded-[10px] bg-brand-600 text-sm font-semibold text-white active:bg-brand-700">
              {vi.list.apply(countOf(draft) - (from ? 1 : 0))}
            </button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Desktop */}
      <div className="hidden flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-[0_1px_2px_rgb(0_0_0/0.03)] lg:flex">
        {search}
        <div className="grid grid-cols-4 items-end gap-3">
          <FilterSelect id="f-stage" label={vi.list.stageFilter} icon={Layers} value={current.stage} onChange={(v) => set('stage', v)}>{stageOptions}</FilterSelect>
          <FilterSelect id="f-source" label={vi.list.sourceFilter} icon={Megaphone} value={current.source} onChange={(v) => set('source', v)}>{sourceOptions}</FilterSelect>
          {isAdmin && <FilterSelect id="f-service" label={vi.list.serviceFilter} icon={Briefcase} value={current.service} onChange={(v) => set('service', v)}>{serviceOptions}</FilterSelect>}
          <FilterSelect id="f-owner" label={vi.list.owner} icon={UserRound} value={current.owner} onChange={(v) => set('owner', v === (defaultOwner ?? '') ? '' : v)}>{ownerOptions}</FilterSelect>
          <FilterSelect id="f-phone" label={vi.list.phoneFilter} icon={Phone} value={current.phone} onChange={(v) => set('phone', v)}>{phoneOptions}</FilterSelect>
          <FilterSelect id="f-call" label={vi.list.callFilter} icon={PhoneCall} value={current.call} onChange={(v) => set('call', v)}>{callOptions}</FilterSelect>
          <button
            type="button"
            onClick={clear}
            disabled={!anyActive && temps.length === 0}
            className="flex h-10 w-fit items-center justify-center gap-1.5 rounded-[10px] border border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-700 transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700 disabled:pointer-events-none disabled:opacity-40"
          >
            <RotateCcw className="size-4" aria-hidden /> {vi.list.clear}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-neutral-600">{vi.list.tempFilter}</span>
          <TempChips value={temps} onChange={onTemps} />
        </div>
      </div>

      {from && to && (
        <div className="flex">
          <span className="inline-flex items-center gap-2 rounded-[10px] border border-brand-200 bg-brand-50 py-1 pl-3 pr-1 text-sm text-brand-800">
            <CalendarRange className="size-4" aria-hidden /> {vi.list.createdBetween(dmy(from), dmy(to))}
            <button type="button" onClick={() => set('from', '')} aria-label={vi.list.clearCreated} className="flex size-7 items-center justify-center rounded-md hover:bg-brand-100">
              <X className="size-4" aria-hidden />
            </button>
          </span>
        </div>
      )}
    </>
  )
}
