'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { askAssistant, confirmAssistantCard } from '@/actions/ai-assistant'
import type { AssistantCard } from '@/lib/ai/cards'
import type { Created } from '@/lib/ai/confirm'
import { continueMessage, shouldAutoContinue } from '@/lib/ai/continue'
import { vi } from '@/i18n/vi'
import { actionErrorMessage } from '@/lib/crm/action-error'
import { AssistantSheet } from './AssistantSheet'

// One assistant for the whole app. The conversation lives here (not in the sheet), so closing
// and reopening the panel keeps it; a reload clears it. Nothing is stored anywhere.

export interface ChatTurn {
  id: string
  role: 'user' | 'assistant'
  content: string
  cards?: AssistantCard[]
  remaining?: string
  hidden?: boolean
}

export type CardState =
  | { status: 'saving' }
  | { status: 'saved'; created: Created }
  | { status: 'dismissed' }
  | { status: 'error'; message: string; fieldErrors?: Record<string, string> }

export interface AssistantApi {
  open: boolean
  setOpen: (open: boolean) => void
  turns: ChatTurn[]
  draft: string
  setDraft: (text: string) => void
  busy: boolean
  error: string | null
  send: (text: string) => Promise<void>
  cardStates: Record<string, CardState>
  edits: Record<string, Record<string, string>>
  setEdit: (cardId: string, key: string, value: string) => void
  dupesConfirmed: Record<string, boolean>
  setDupesConfirmed: (cardId: string, value: boolean) => void
  confirm: (card: AssistantCard) => Promise<void>
  dismiss: (card: AssistantCard) => void
}

const AssistantContext = createContext<AssistantApi | null>(null)

export function useAssistant(): AssistantApi | null {
  return useContext(AssistantContext)
}

const MAX_TURNS = 16

export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cardStates, setCardStates] = useState<Record<string, CardState>>({})
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({})
  const [dupesConfirmed, setDupes] = useState<Record<string, boolean>>({})
  const counter = useRef(0)
  const nextId = () => `t${++counter.current}`
  // The turn list is also kept in a ref so a confirm handler can continue the conversation
  // without waiting for a render.
  const turnsRef = useRef<ChatTurn[]>([])
  const busyRef = useRef(false)
  const autoUsed = useRef(0)

  const commit = useCallback((update: (t: ChatTurn[]) => ChatTurn[]) => {
    turnsRef.current = update(turnsRef.current)
    setTurns(turnsRef.current)
  }, [])

  // Cmd/Ctrl+J toggles the panel from anywhere.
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

  /** One model call on the last 16 turns; the reply (and its cards) is appended. */
  const ask = useCallback(async () => {
    setError(null)
    setBusy(true)
    busyRef.current = true
    try {
      const history = turnsRef.current.slice(-MAX_TURNS).map(({ role, content }) => ({ role, content }))
      const result = await askAssistant(history)
      if (!result.ok) setError(result.error)
      else {
        const { reply, cards, remaining } = result.value
        commit((t) => [...t, { id: nextId(), role: 'assistant', content: reply, cards, remaining }])
      }
    } catch (e) {
      setError(actionErrorMessage(e, vi.ai.failed))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [commit])

  const send = useCallback(
    async (text: string) => {
      const message = text.trim()
      if (message === '' || busyRef.current) return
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
      setCardStates((s) => ({ ...s, [card.id]: { status: 'saving' } }))
      const edited = edits[card.id] ?? {}
      let saved: string | null = null
      try {
        const result = await confirmAssistantCard({
          ...card,
          fields: card.fields.map((f) => ({ ...f, value: edited[f.key] ?? f.value })),
          confirmDuplicates: dupesConfirmed[card.id] === true,
        })
        if (result.ok) {
          setCardStates((s) => ({ ...s, [card.id]: { status: 'saved', created: result.value } }))
          note(result.value.summary)
          router.refresh()
          saved = result.value.summary
        } else {
          setCardStates((s) => ({ ...s, [card.id]: { status: 'error', message: result.error, fieldErrors: result.fieldErrors } }))
        }
      } catch (e) {
        setCardStates((s) => ({ ...s, [card.id]: { status: 'error', message: actionErrorMessage(e, vi.ai.failed) } }))
      }
      if (saved === null) return

      // Multi-step request: if the model recorded steps left and every card of that turn is
      // saved, send one hidden follow-up. It never confirms anything.
      const turn = turnsRef.current.find((t) => t.cards?.some((c) => c.id === card.id))
      const statuses = (turn?.cards ?? []).map((c) => (c.id === card.id ? 'saved' : cardStates[c.id]?.status))
      if (
        turn?.remaining &&
        shouldAutoContinue({ remaining: turn.remaining, used: autoUsed.current, cardStatuses: statuses, busy: busyRef.current })
      ) {
        autoUsed.current += 1
        commit((t) => [...t, { id: nextId(), role: 'user', content: continueMessage(saved, turn.remaining ?? ''), hidden: true }])
        await ask()
      }
    },
    [edits, dupesConfirmed, cardStates, note, router, ask, commit]
  )

  const dismiss = useCallback(
    (card: AssistantCard) => {
      setCardStates((s) => ({ ...s, [card.id]: { status: 'dismissed' } }))
      note(`Nhân viên đã bỏ thẻ "${card.title}"; chưa lưu gì.`)
    },
    [note]
  )

  const api = useMemo<AssistantApi>(
    () => ({
      open,
      setOpen,
      turns,
      draft,
      setDraft,
      busy,
      error,
      send,
      cardStates,
      edits,
      setEdit: (cardId, key, value) => setEdits((e) => ({ ...e, [cardId]: { ...e[cardId], [key]: value } })),
      dupesConfirmed,
      setDupesConfirmed: (cardId, value) => setDupes((d) => ({ ...d, [cardId]: value })),
      confirm,
      dismiss,
    }),
    [open, turns, draft, busy, error, send, cardStates, edits, dupesConfirmed, confirm, dismiss]
  )

  return (
    <AssistantContext.Provider value={api}>
      {children}
      <AssistantSheet />
    </AssistantContext.Provider>
  )
}
