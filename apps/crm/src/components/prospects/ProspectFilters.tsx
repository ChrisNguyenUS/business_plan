'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useTransition } from 'react'
import type { LucideIcon } from 'lucide-react'
import { CalendarRange, ChevronDown, Layers, Megaphone, RotateCcw, Search, UserRound, X } from 'lucide-react'
import { SOURCES, STAGES } from '@/lib/crm/stages'
import { memberLabel } from '@/lib/crm/team'
import type { TeamMember } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

function FilterSelect({ id, label, icon: Icon, value, onChange, children }: { id: string; label: string; icon: LucideIcon; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-medium text-neutral-600">{label}</label>
      <div className="relative">
        <Icon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`h-10 w-full appearance-none rounded-[10px] border bg-white pl-9 pr-8 text-sm outline-none transition-colors hover:border-neutral-300 focus:border-violet-500 focus:ring-3 focus:ring-violet-500/15 ${value ? 'border-violet-300 text-violet-800' : 'border-neutral-200 text-neutral-800'}`}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
      </div>
    </div>
  )
}

/** Search (browser only, never in the URL) + stage / source / owner (keys and uuids in the URL). */
export function ProspectFilters({ team, q, onQ, onFiltersChange, onClear, anyActive }: {
  team: TeamMember[]; q: string; onQ: (q: string) => void; onFiltersChange: () => void; onClear: () => void; anyActive: boolean
}) {
  const router = useRouter()
  const sp = useSearchParams()
  const [, startTransition] = useTransition()

  const from = sp.get('from')
  const to = sp.get('to')
  const dmy = (iso: string) => iso.split('-').reverse().join('/')

  function set(key: string, value: string) {
    const next = new URLSearchParams(sp.toString())
    if (value) next.set(key, value)
    else next.delete(key)
    if (key === 'from') next.delete('to')
    onFiltersChange()
    startTransition(() => router.replace(`/prospects${next.size ? `?${next}` : ''}`, { scroll: false }))
  }

  function clear() {
    onClear()
    if (['stage', 'source', 'owner', 'from'].some((k) => sp.get(k))) startTransition(() => router.replace('/prospects', { scroll: false }))
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-[0_1px_2px_rgb(0_0_0/0.03)]">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => onQ(e.target.value)}
          placeholder={vi.list.search}
          aria-label={vi.list.search}
          autoComplete="off"
          className="h-11 w-full rounded-[10px] border border-neutral-200 bg-white pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-neutral-400 hover:border-neutral-300 focus:border-violet-500 focus:ring-3 focus:ring-violet-500/15"
        />
      </div>
      <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[1fr_1fr_1fr_auto]">
        <FilterSelect id="f-stage" label={vi.list.stageFilter} icon={Layers} value={sp.get('stage') ?? ''} onChange={(v) => set('stage', v)}>
          <option value="">{vi.list.all}</option>
          {STAGES.map((s) => <option key={s} value={s}>{vi.stage[s]}</option>)}
        </FilterSelect>
        <FilterSelect id="f-source" label={vi.list.sourceFilter} icon={Megaphone} value={sp.get('source') ?? ''} onChange={(v) => set('source', v)}>
          <option value="">{vi.list.all}</option>
          {SOURCES.map((s) => <option key={s} value={s}>{vi.source[s]}</option>)}
        </FilterSelect>
        <FilterSelect id="f-owner" label={vi.list.owner} icon={UserRound} value={sp.get('owner') ?? ''} onChange={(v) => set('owner', v)}>
          <option value="">{vi.list.all}</option>
          <option value="me">{vi.list.me}</option>
          <option value="none">{vi.list.noOwner}</option>
          {team.map((m) => <option key={m.id} value={m.id}>{memberLabel(m)}</option>)}
        </FilterSelect>
        <button
          type="button"
          onClick={clear}
          disabled={!anyActive}
          className="flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-700 transition-colors hover:border-violet-200 hover:bg-violet-50 hover:text-violet-700 disabled:pointer-events-none disabled:opacity-40"
        >
          <RotateCcw className="size-4" aria-hidden /> {vi.list.clear}
        </button>
      </div>
      {from && to && (
        <div className="flex">
          <span className="inline-flex items-center gap-2 rounded-[10px] border border-violet-200 bg-violet-50 py-1 pl-3 pr-1 text-sm text-violet-800">
            <CalendarRange className="size-4" aria-hidden /> {vi.list.createdBetween(dmy(from), dmy(to))}
            <button type="button" onClick={() => set('from', '')} aria-label={vi.list.clearCreated} className="flex size-7 items-center justify-center rounded-md hover:bg-violet-100">
              <X className="size-4" aria-hidden />
            </button>
          </span>
        </div>
      )}
    </div>
  )
}
