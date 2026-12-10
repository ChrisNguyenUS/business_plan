'use client'

import { CircleCheck, Search, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getClients } from '@/actions/clients'
import { useT } from '@/i18n/client'

interface ClientSearchResult {
  id: string
  first_name: string
  last_name: string
  a_number: string | null
}

/**
 * Search box that picks one existing client. Extracted from
 * cases/new/page.tsx when New Job became another user, with the
 * setState-in-effect lint error removed and initialName, title and
 * description added.
 */
export default function ClientLookup({
  value,
  onChange,
  initialName = '',
  title,
  description,
}: {
  value: string
  onChange: (id: string, name: string) => void
  /** Shown while `value` is already set on first render, for example from a URL. */
  initialName?: string
  /** Heading above the search box; omitted when not given. */
  title?: string
  /** Paragraph under the heading; omitted when not given. */
  description?: string
}) {
  const t = useT().clients.lookup
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<ClientSearchResult[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [selectedName, setSelectedName] = useState(initialName)
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    if (!search.trim()) return
    const delay = setTimeout(async () => {
      setResults(await getClients(search))
    }, 300)
    return () => clearTimeout(delay)
  }, [search])

  // Old results stay hidden while the box is empty, as clearing them did before.
  const visibleResults = search.trim() ? results : []

  return (
    <div className="relative w-full" ref={wrapperRef}>
      {title && <h2 className="text-sm font-medium text-fg mb-1">{title}</h2>}
      {description && <p className="text-xs text-fg-tertiary mb-4">{description}</p>}

      <label className="mb-1.5 flex justify-between text-xs font-medium text-fg-secondary">
        <span>{t.label}</span>
        {value && <span className="text-primary cursor-pointer hover:underline" onClick={() => { onChange('', ''); setSelectedName(''); setSearch('') }}>{t.clear}</span>}
      </label>

      {value ? (
        <div className="w-full px-3 py-2.5 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded bg-green-200/50 flex items-center justify-center shrink-0">
              <User className="size-3.5 text-green-700" aria-hidden />
            </div>
            <div>
              <p className="font-semibold">{selectedName}</p>
              <p className="text-xs text-green-700 mt-0.5">{t.selected}</p>
            </div>
          </div>
          <CircleCheck className="size-3.5 text-green-600" aria-hidden />
        </div>
      ) : (
        <>
          <div className="relative">
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setIsOpen(true) }}
              onFocus={() => setIsOpen(true)}
              placeholder={t.placeholder}
              className="h-8 w-full rounded-md border border-line bg-background pl-2.5 pr-8 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
            />
            <Search className="absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-tertiary" aria-hidden />
          </div>

          {isOpen && search.trim() && (
            <div className="absolute z-20 w-full mt-2 bg-background border border-line rounded-lg shadow-lg overflow-hidden">
              <div className="bg-surface-secondary px-4 py-2 border-b border-line">
                <p className="text-xs text-fg-tertiary">{t.matches(visibleResults.length)}</p>
              </div>
              <div className="max-h-[300px] overflow-y-auto">
                {visibleResults.length > 0 ? (
                  visibleResults.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        onChange(c.id, `${c.first_name} ${c.last_name}`)
                        setSelectedName(`${c.first_name} ${c.last_name}`)
                        setIsOpen(false)
                        setSearch('')
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-surface-secondary border-b border-line last:border-0 flex items-center gap-4 transition-colors"
                    >
                      <div className="size-7 rounded-md bg-brand-soft text-primary flex items-center justify-center shrink-0">
                        <User className="size-4" aria-hidden />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-fg truncate">{c.first_name} {c.last_name}</p>
                        <p className="text-xs text-fg-tertiary truncate">
                          {c.a_number ? `A# ${c.a_number}` : t.noANumber}
                        </p>
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="px-3 py-4 text-sm text-center text-fg-secondary">{t.none}</div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
