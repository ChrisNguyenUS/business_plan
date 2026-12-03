'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'

/** Sidebar search: Enter opens the Clients list filtered by the query. */
export default function SearchBar() {
  const [query, setQuery] = useState('')
  const router = useRouter()

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      const q = query.trim()
      if (q) {
        router.push(`/clients?q=${encodeURIComponent(q)}`)
        setQuery('')
      }
    }
    if (e.key === 'Escape') {
      setQuery('')
      ;(e.target as HTMLInputElement).blur()
    }
  }

  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-fg-tertiary"
        aria-hidden
      />
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Search clients…"
        aria-label="Search clients"
        className="h-7 w-full rounded-md border border-transparent bg-transparent pr-2 pl-7 text-sm text-fg outline-none placeholder:text-fg-tertiary hover:bg-sidebar-accent focus:border-line-strong focus:bg-background"
        autoComplete="off"
      />
    </div>
  )
}
