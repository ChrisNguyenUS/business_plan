'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useTransition } from 'react'
import { SOURCES, STAGES } from '@/lib/crm/stages'
import type { TeamMember } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const selectCls = 'min-h-11 w-full rounded-full border border-neutral-200 bg-white px-3 text-sm md:w-auto'

/** Filters put only keys and uuids in the URL. */
export function ProspectFilters({ team }: { team: TeamMember[] }) {
  const router = useRouter()
  const sp = useSearchParams()
  const [, startTransition] = useTransition()

  function set(key: string, value: string) {
    const next = new URLSearchParams(sp.toString())
    if (value) next.set(key, value)
    else next.delete(key)
    startTransition(() => router.replace(`/prospects${next.size ? `?${next}` : ''}`))
  }

  return (
    <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap">
      <select aria-label={vi.list.stageCol} className={selectCls} value={sp.get('stage') ?? ''} onChange={(e) => set('stage', e.target.value)}>
        <option value="">{vi.list.allStages}</option>
        {STAGES.map((s) => <option key={s} value={s}>{vi.stage[s]}</option>)}
      </select>
      <select aria-label={vi.form.source} className={selectCls} value={sp.get('source') ?? ''} onChange={(e) => set('source', e.target.value)}>
        <option value="">{vi.list.allSources}</option>
        {SOURCES.map((s) => <option key={s} value={s}>{vi.source[s]}</option>)}
      </select>
      <select aria-label={vi.list.owner} className={selectCls} value={sp.get('owner') ?? ''} onChange={(e) => set('owner', e.target.value)}>
        <option value="">{vi.list.allOwners}</option>
        <option value="me">{vi.list.me}</option>
        <option value="none">{vi.list.noOwner}</option>
        {team.map((m) => <option key={m.id} value={m.id}>{m.full_name ?? m.id.slice(0, 8)}</option>)}
      </select>
      <select aria-label={vi.list.colorLabel} className={selectCls} value={sp.get('color') ?? ''} onChange={(e) => set('color', e.target.value)}>
        <option value="">{vi.list.allColors}</option>
        <option value="red">{vi.follow.red}</option>
        <option value="yellow">{vi.follow.yellow}</option>
        <option value="ok">{vi.follow.ok}</option>
      </select>
    </div>
  )
}
