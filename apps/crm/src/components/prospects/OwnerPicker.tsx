// apps/crm/src/components/prospects/OwnerPicker.tsx
'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search, UserRound } from 'lucide-react'
import type { TeamMember } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

type Option = { id: string; label: string }

/** Searchable "Người phụ trách" picker. Posts owner_id ('' = unclaimed) through a hidden input. */
export function OwnerPicker({ name, team, meId, isAdmin, defaultValue, onChange }: {
  name: string; team: TeamMember[]; meId: string | null; isAdmin: boolean; defaultValue: string; onChange?: () => void
}) {
  // Same rule as before: a sales rep can only pick themself (the DB guard enforces it too).
  const options: Option[] = useMemo(() => [
    { id: '', label: vi.detail.unclaimed },
    ...team
      .filter((m) => isAdmin || m.id === meId)
      .map((m) => ({
        id: m.id,
        label: m.full_name ? `${m.full_name}${m.id === meId ? ` ${vi.form.me}` : ''}` : m.id === meId ? vi.form.meNoName : vi.form.noName,
      })),
  ], [team, meId, isAdmin])

  const [value, setValue] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const listId = useId()

  const q = query.trim().toLowerCase()
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options
  const current = options.find((o) => o.id === value) ?? options[0]

  useEffect(() => {
    if (!open) return
    search.current?.focus()
    const close = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  function openList() {
    setQuery('')
    setActive(Math.max(0, options.findIndex((o) => o.id === value)))
    setOpen(true)
  }

  function choose(o: Option) {
    if (o.id !== value) onChange?.()
    setValue(o.id)
    setOpen(false)
    root.current?.querySelector('button')?.focus()
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, shown.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[active]) choose(shown[active]) }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); root.current?.querySelector('button')?.focus() }
  }

  return (
    <div ref={root} className="relative">
      <input type="hidden" name={name} value={value} />
      <button
        id={name}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); openList() } }}
        className="flex h-10 w-full items-center gap-2 rounded-[10px] border border-neutral-200 bg-white pl-3 pr-2.5 text-left text-sm text-neutral-900 outline-none transition-colors hover:border-neutral-300 focus-visible:border-violet-500 focus-visible:ring-3 focus-visible:ring-violet-500/15"
      >
        <UserRound className="size-4 shrink-0 text-neutral-400" aria-hidden />
        <span className={`flex-1 truncate ${value ? '' : 'text-neutral-500'}`}>{current.label}</span>
        <ChevronDown className="size-4 shrink-0 text-neutral-400" aria-hidden />
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-[10px] border border-neutral-200 bg-white shadow-lg animate-in fade-in zoom-in-95">
          <div className="flex items-center gap-2 border-b border-neutral-100 px-3">
            <Search className="size-4 shrink-0 text-neutral-400" aria-hidden />
            <input
              ref={search}
              role="combobox"
              aria-controls={listId}
              aria-expanded
              aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
              aria-label={vi.form.ownerSearch}
              placeholder={vi.form.ownerSearch}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0) }}
              onKeyDown={onKey}
              className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-neutral-400"
            />
          </div>
          <ul id={listId} role="listbox" className="max-h-60 overflow-y-auto p-1">
            {shown.length === 0 && <li className="px-3 py-2 text-sm text-neutral-500">{vi.form.ownerNoMatch}</li>}
            {shown.map((o, i) => (
              <li
                key={o.id || 'none'}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={o.id === value}
                onPointerEnter={() => setActive(i)}
                onClick={() => choose(o)}
                className={`flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm ${i === active ? 'bg-violet-50 text-violet-900' : 'text-neutral-800'} ${o.id ? '' : 'text-neutral-500'}`}
              >
                <span className="flex-1 truncate">{o.label}</span>
                {o.id === value && <Check className="size-4 text-violet-600" aria-hidden />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
