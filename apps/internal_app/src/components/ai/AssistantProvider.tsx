'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { askAssistant, confirmAssistantCard } from '@/actions/ai-assistant'
import type { AssistantCard } from '@/lib/ai/assistant/tools'
import { AssistantContext, type AssistantApi, type ChatTurn, type CardState } from './assistant-context'
import { AssistantSheet } from './AssistantSheet'

// One assistant for the whole app. The conversation lives here (not in the
// sheet), so closing and reopening the panel keeps it; a reload or "New chat"
// clears it. Nothing is stored anywhere.

export function AssistantProvider({ children, initialOpen = false }: { children: React.ReactNode; initialOpen?: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(initialOpen)
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cardStates, setCardStates] = useState<Record<string, CardState>>({})
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({})
  const counter = useRef(0)
  const nextId = () => `t${++counter.current}`

  const openAssistant = useCallback((prefill?: string) => {
    if (prefill !== undefined) setDraft(prefill)
    setOpen(true)
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'j') {
        event.preventDefault()
        setOpen((value) => !value)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const send = useCallback(
    async (text: string) => {
      const message = text.trim()
      if (message === '' || pending) return
      const next: ChatTurn[] = [...turns, { id: nextId(), role: 'user', content: message }]
      setTurns(next)
      setDraft('')
      setError(null)
      setPending(true)
      try {
        const result = await askAssistant(next.map(({ role, content }) => ({ role, content })))
        if (!result.ok) setError(result.error)
        else setTurns((t) => [...t, { id: nextId(), role: 'assistant', content: result.value.reply, cards: result.value.cards }])
      } catch {
        setError('Could not reach the assistant. Try again.')
      } finally {
        setPending(false)
      }
    },
    [turns, pending]
  )

  const note = useCallback((content: string) => setTurns((t) => [...t, { id: nextId(), role: 'assistant', content, hidden: true }]), [])

  const confirm = useCallback(
    async (card: AssistantCard) => {
      setCardStates((s) => ({ ...s, [card.id]: { status: 'busy' } }))
      const edited = edits[card.id] ?? {}
      try {
        const result = await confirmAssistantCard({
          type: card.type,
          recordRef: card.recordRef ? { kind: card.recordRef.kind, id: card.recordRef.id } : undefined,
          fields: card.fields.map((f) => ({ key: f.key, value: edited[f.key] ?? f.value })),
        })
        if (result.ok) {
          setCardStates((s) => ({ ...s, [card.id]: { status: 'saved', created: result.value } }))
          note(result.value.summary)
          router.refresh()
        } else {
          setCardStates((s) => ({ ...s, [card.id]: { status: 'error', message: result.error } }))
        }
      } catch {
        setCardStates((s) => ({ ...s, [card.id]: { status: 'error', message: 'Could not save. Try again.' } }))
      }
    },
    [edits, note, router]
  )

  const dismiss = useCallback(
    (card: AssistantCard) => {
      setCardStates((s) => ({ ...s, [card.id]: { status: 'dismissed' } }))
      note(`Staff cancelled the "${card.title}" card; nothing was saved.`)
    },
    [note]
  )

  const api = useMemo<AssistantApi>(
    () => ({
      open,
      setOpen,
      openAssistant,
      turns,
      draft,
      setDraft,
      pending,
      error,
      send,
      newChat: () => {
        setTurns([])
        setDraft('')
        setError(null)
        setCardStates({})
        setEdits({})
      },
      cardStates,
      edits,
      setEdit: (cardId, key, value) => setEdits((e) => ({ ...e, [cardId]: { ...e[cardId], [key]: value } })),
      confirm,
      dismiss,
    }),
    [open, openAssistant, turns, draft, pending, error, send, cardStates, edits, confirm, dismiss]
  )

  return (
    <AssistantContext.Provider value={api}>
      {children}
      <AssistantSheet />
    </AssistantContext.Provider>
  )
}
