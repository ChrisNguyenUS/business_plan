'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { askAssistant, confirmAssistantCard } from '@/actions/ai-assistant'
import { continueMessage, shouldAutoContinue } from '@/lib/ai/assistant/continue'
import type { AssistantCard } from '@/lib/ai/assistant/tools'
import { AssistantContext, type AssistantApi, type ChatTurn, type CardState } from './assistant-context'
import { AssistantChat } from './AssistantChat'
import { useT, useErr } from '@/i18n/client'

// One assistant for the whole app. The conversation lives here (not in the
// sheet), so closing and reopening the panel keeps it; a reload or "New chat"
// clears it. Nothing is stored anywhere.

export function AssistantProvider({ children, initialOpen = false }: { children: React.ReactNode; initialOpen?: boolean }) {
  const router = useRouter()
  const t = useT().ai.chat
  const tr = useErr()
  const [open, setOpen] = useState(initialOpen)
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cardStates, setCardStates] = useState<Record<string, CardState>>({})
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({})
  const counter = useRef(0)
  const nextId = () => `t${++counter.current}`
  // The turn list is also kept in a ref so a confirm handler can continue the
  // conversation without waiting for a render (no effects involved).
  const turnsRef = useRef<ChatTurn[]>([])
  const pendingRef = useRef(false)
  const autoUsed = useRef(0)

  const commit = useCallback((update: (t: ChatTurn[]) => ChatTurn[]) => {
    turnsRef.current = update(turnsRef.current)
    setTurns(turnsRef.current)
  }, [])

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

  /** One model call on the current history; the reply (and its cards) is appended. */
  const ask = useCallback(async () => {
    setError(null)
    setPending(true)
    pendingRef.current = true
    try {
      const result = await askAssistant(turnsRef.current.map(({ role, content }) => ({ role, content })))
      if (!result.ok) setError(tr(result.error))
      else {
        const { reply, cards, remaining } = result.value
        commit((t) => [...t, { id: nextId(), role: 'assistant', content: reply, cards, remaining }])
      }
    } catch {
      setError(t.unreachable)
    } finally {
      pendingRef.current = false
      setPending(false)
    }
  }, [commit, t, tr])

  const send = useCallback(
    async (text: string) => {
      const message = text.trim()
      if (message === '' || pendingRef.current) return
      autoUsed.current = 0
      commit((t) => [...t, { id: nextId(), role: 'user', content: message }])
      setDraft('')
      await ask()
    },
    [ask, commit]
  )

  const note = useCallback(
    (content: string) => commit((t) => [...t, { id: nextId(), role: 'assistant', content, hidden: true }]),
    [commit]
  )

  const confirm = useCallback(
    async (card: AssistantCard) => {
      setCardStates((s) => ({ ...s, [card.id]: { status: 'busy' } }))
      const edited = edits[card.id] ?? {}
      let saved: string | null = null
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
          saved = result.value.summary
        } else {
          setCardStates((s) => ({ ...s, [card.id]: { status: 'error', message: tr(result.error) } }))
        }
      } catch {
        setCardStates((s) => ({ ...s, [card.id]: { status: 'error', message: t.saveFailed } }))
      }
      if (saved === null) return
      const summary: string = saved

      // Multi-step request: if the model recorded steps left and every card of
      // that turn is now saved, send one hidden follow-up. Never confirms anything.
      const turn = turnsRef.current.find((t) => t.cards?.some((c) => c.id === card.id))
      const statuses = (turn?.cards ?? []).map((c) => (c.id === card.id ? 'saved' : cardStates[c.id]?.status))
      if (
        turn?.remaining &&
        shouldAutoContinue({ remaining: turn.remaining, used: autoUsed.current, cardStatuses: statuses, busy: pendingRef.current })
      ) {
        autoUsed.current += 1
        commit((t) => [...t, { id: nextId(), role: 'user', content: continueMessage(summary, turn.remaining ?? ''), hidden: true }])
        await ask()
      }
    },
    [edits, cardStates, note, router, ask, commit, t, tr]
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
        commit(() => [])
        autoUsed.current = 0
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
    [open, openAssistant, turns, draft, pending, error, send, cardStates, edits, confirm, dismiss, commit]
  )

  return (
    <AssistantContext.Provider value={api}>
      {children}
      <AssistantChat />
    </AssistantContext.Provider>
  )
}
