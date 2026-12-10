'use client'

import { createContext, useContext, useMemo, useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { useT } from '@/i18n/client'

interface SelectionValue {
  /** The rows on screen, in table order. */
  ids: readonly string[]
  selected: ReadonlySet<string>
  toggle(id: string): void
  setAll(on: boolean): void
  replace(ids: Iterable<string>): void
}

const SelectionContext = createContext<SelectionValue | null>(null)

export function useSelection(): SelectionValue {
  const value = useContext(SelectionContext)
  if (!value) throw new Error('useSelection needs a SelectionProvider')
  return value
}

/**
 * Which rows of one table are ticked. What counts is derived in render from
 * the rows on screen, so a deleted, hidden or filtered-away row drops out
 * without an effect.
 */
export function SelectionProvider({ ids, children }: { ids: readonly string[]; children: React.ReactNode }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())
  const value = useMemo<SelectionValue>(() => {
    const selected = new Set(ids.filter((id) => picked.has(id)))
    return {
      ids,
      selected,
      toggle: (id) =>
        setPicked((prev) => {
          const next = new Set(prev)
          if (next.has(id)) next.delete(id)
          else next.add(id)
          return next
        }),
      setAll: (on) => setPicked(on ? new Set(ids) : new Set()),
      replace: (keep) => setPicked(new Set(keep)),
    }
  }, [ids, picked])
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>
}

export function RowCheckbox({ id, label }: { id: string; label: string }) {
  const { selected, toggle } = useSelection()
  const t = useT().list.selection
  return <Checkbox checked={selected.has(id)} onCheckedChange={() => toggle(id)} aria-label={t.row(label)} />
}

export function SelectAllCheckbox() {
  const { ids, selected, setAll } = useSelection()
  const t = useT().list.selection
  const state = selected.size === 0 ? false : selected.size === ids.length ? true : 'indeterminate'
  return <Checkbox checked={state} onCheckedChange={() => setAll(state !== true)} aria-label={t.all} />
}
