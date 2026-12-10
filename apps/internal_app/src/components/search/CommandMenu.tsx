'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { Sparkles } from 'lucide-react'
import { useAssistant } from '@/components/ai/assistant-context'
import { searchRecords } from '@/actions/search'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { NEW_TASK_HREF, buildCommands, filterCommands, type AppCommand } from '@/lib/search/commands'
import { MIN_TERM, cleanSearchTerm } from '@/lib/search/term'
import { isTyping } from '@/lib/search/is-typing'
import { FOCUS_NEW_TASK_EVENT } from '@/lib/tasks/focus'
import { pushRecent, readRecent, type RecentItem } from '@/lib/search/recent'
import { PEEK_LIST, parsePeek, peekHref, recordHref, type Peek } from '@/lib/peek/param'
import type { Hit, SearchHits } from '@/lib/search/types'
import type { FavoriteLink } from '@/lib/views/db'

export const OPEN_COMMAND_EVENT = 'mos:open-command'

/** The sidebar and mobile search buttons open the menu through this event. */
export function openCommandMenu() {
  window.dispatchEvent(new Event(OPEN_COMMAND_EVENT))
}

const SEARCH_DELAY = 250
const HIT_GROUPS = [
  ['clients', 'Clients'],
  ['cases', 'Cases'],
  ['eb3', 'EB-3'],
  ['leads', 'Leads'],
] as const

/** Recent can hold a client, a case and an EB-3 case with the same name. */
const KIND_LABELS: Record<Peek['kind'], string> = { client: 'Client', case: 'Case', eb3: 'EB-3', lead: 'Lead' }

const recordValue = (peek: Peek) => `rec:${peek.kind}:${peek.id}`

function peekOfValue(value: string): Peek | null {
  const [tag, kind, id] = value.split(':')
  return tag === 'rec' ? parsePeek(`${kind}:${id}`) : null
}

function RecordRow({ label, sub }: { label: string; sub?: string | null }) {
  return (
    <span className="flex min-w-0 flex-1 items-baseline gap-2">
      <span className="truncate">{label}</span>
      {sub && <span className="truncate text-xs text-fg-tertiary">{sub}</span>}
    </span>
  )
}

export function CommandMenu({ isAdmin, favorites }: { isAdmin: boolean; favorites: FavoriteLink[] }) {
  const router = useRouter()
  const assistant = useAssistant()
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const [hits, setHits] = useState<SearchHits | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [recent, setRecent] = useState<RecentItem[]>([])
  const [selected, setSelected] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Set by go(): after a navigation, focus belongs to the new page, not the button that opened the menu.
  const leaving = useRef<'page' | 'new-task' | null>(null)
  const request = useRef(0)
  const commands = useMemo(() => buildCommands({ isAdmin }), [isAdmin])

  const show = useCallback((next: boolean) => {
    if (timer.current) clearTimeout(timer.current)
    request.current += 1
    setTerm('')
    setHits(null)
    setStatus('idle')
    if (next) setRecent(readRecent(window.localStorage))
    setOpen(next)
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        show(!open)
      } else if (event.key === '/' && !open && !event.metaKey && !event.ctrlKey && !isTyping(event.target)) {
        event.preventDefault()
        show(true)
      }
    }
    function onOpen() {
      show(true)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_COMMAND_EVENT, onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_COMMAND_EVENT, onOpen)
    }
  }, [open, show])

  function onTermChange(value: string) {
    setTerm(value)
    if (timer.current) clearTimeout(timer.current)
    const id = ++request.current
    const clean = cleanSearchTerm(value)
    if (clean.length < MIN_TERM) {
      setHits(null)
      setStatus('idle')
      return
    }
    // Old hits must not stay clickable under a new term while it loads.
    setHits(null)
    setStatus('loading')
    timer.current = setTimeout(async () => {
      try {
        const result = await searchRecords(clean)
        if (id !== request.current) return
        setHits(result.ok ? result.value : null)
        setStatus(result.ok ? 'idle' : 'error')
      } catch {
        if (id !== request.current) return
        setHits(null)
        setStatus('error')
      }
    }, SEARCH_DELAY)
  }

  function go(href: string) {
    leaving.current = href === NEW_TASK_HREF ? 'new-task' : 'page'
    show(false)
    router.push(href)
  }

  function askAi(text: string) {
    leaving.current = 'page'
    show(false)
    assistant?.openAssistant(text)
  }

  function openRecord(peek: Peek, label: string, inPanel: boolean) {
    pushRecent(window.localStorage, { kind: peek.kind, id: peek.id, label })
    go(inPanel ? peekHref(PEEK_LIST[peek.kind], '', peek) : recordHref(peek))
  }

  const records: (RecentItem | Hit)[] = [...recent, ...(hits ? HIT_GROUPS.flatMap(([key]) => hits[key]) : [])]
  const labels = new Map(records.map((r) => [recordValue(r), r.label]))

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return
    const peek = peekOfValue(selected)
    if (!peek) return
    event.preventDefault()
    openRecord(peek, labels.get(selected) ?? 'Record', true)
  }

  const clean = cleanSearchTerm(term)
  const shown = filterCommands(commands, clean)
  const byGroup = (group: AppCommand['group']) => shown.filter((c) => c.group === group)
  const hitCount = hits ? HIT_GROUPS.reduce((n, [key]) => n + hits[key].length, 0) : 0
  const noMatches = clean.length > 0 && status === 'idle' && shown.length === 0 && hitCount === 0

  const aiItem = assistant ? (
    <CommandGroup heading="AI">
      <CommandItem value="ai:ask" onSelect={() => askAi(term.trim())}>
        <Sparkles aria-hidden />
        <span className="truncate">{clean ? `Ask AI: ${clean}` : 'Ask AI…'}</span>
      </CommandItem>
    </CommandGroup>
  ) : null

  return (
    <DialogPrimitive.Root open={open} onOpenChange={show}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            if (!leaving.current) return
            event.preventDefault()
            // The Dashboard may already be showing ?add=task, so autoFocus won't fire again.
            if (leaving.current === 'new-task') window.dispatchEvent(new Event(FOCUS_NEW_TASK_EVENT))
            leaving.current = null
          }}
          className="fixed top-[15vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-lg border border-line bg-popover shadow-lg"
        >
          <DialogPrimitive.Title className="sr-only">Search</DialogPrimitive.Title>
          <Command label="Search" shouldFilter={false} value={selected} onValueChange={setSelected} onKeyDown={onKeyDown}>
            <CommandInput value={term} onValueChange={onTermChange} placeholder="Search records, pages, actions…" />
            <CommandList>
              {status === 'loading' && (
                <p role="status" className="px-3 py-2 text-xs text-fg-tertiary">
                  Searching…
                </p>
              )}
              {status === 'error' && (
                <p role="alert" className="px-3 py-2 text-xs text-red-600">
                  Search failed. Try again.
                </p>
              )}
              {noMatches && (
                <p role="status" className="px-3 py-6 text-center text-sm text-fg-tertiary">
                  No matches
                </p>
              )}
              {!clean && recent.length > 0 && (
                <CommandGroup heading="Recent">
                  {recent.map((item) => (
                    <CommandItem key={recordValue(item)} value={recordValue(item)} onSelect={() => openRecord(item, item.label, false)}>
                      <RecordRow label={item.label} sub={KIND_LABELS[item.kind]} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {!clean && favorites.length > 0 && (
                <CommandGroup heading="Favorites">
                  {favorites.map((fav) => (
                    <CommandItem key={fav.id} value={`fav:${fav.id}`} onSelect={() => go(fav.href)}>
                      <RecordRow label={fav.label} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {clean !== '' && aiItem}
              {hits &&
                HIT_GROUPS.map(([key, heading]) =>
                  hits[key].length === 0 ? null : (
                    <CommandGroup key={key} heading={heading}>
                      {hits[key].map((hit) => (
                        <CommandItem key={recordValue(hit)} value={recordValue(hit)} onSelect={() => openRecord(hit, hit.label, false)}>
                          <RecordRow label={hit.label} sub={hit.sub} />
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  )
                )}
              {(['Go to', 'Create'] as const).map((group) =>
                byGroup(group).length === 0 ? null : (
                  <CommandGroup key={group} heading={group}>
                    {byGroup(group).map((command) => (
                      <CommandItem key={command.id} value={`cmd:${command.id}`} onSelect={() => go(command.href)}>
                        {command.label}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )
              )}
              {clean === '' && aiItem}
            </CommandList>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
