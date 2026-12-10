'use client'

import { createContext, useContext } from 'react'
import type { Created } from '@/lib/ai/assistant/confirm'
import type { AssistantCard } from '@/lib/ai/assistant/tools'

// The assistant's shared state shape and hook. Kept apart from the provider so
// the buttons and Cmd+K can use it without pulling in the server actions.

export interface ChatTurn {
  id: string
  role: 'user' | 'assistant'
  content: string
  cards?: AssistantCard[]
  /** Steps the model says are left after this turn's cards (drives auto-continue). */
  remaining?: string
  /** Result notes ("Created client …") are sent to the model but not shown. */
  hidden?: boolean
}

export type CardState =
  | { status: 'busy' }
  | { status: 'saved'; created: Created }
  | { status: 'dismissed' }
  | { status: 'error'; message: string }

export interface AssistantApi {
  open: boolean
  setOpen: (open: boolean) => void
  /** Opens the panel; `prefill` replaces what is in the message box. */
  openAssistant: (prefill?: string) => void
  turns: ChatTurn[]
  draft: string
  setDraft: (text: string) => void
  pending: boolean
  error: string | null
  send: (text: string) => Promise<void>
  newChat: () => void
  cardStates: Record<string, CardState>
  edits: Record<string, Record<string, string>>
  setEdit: (cardId: string, key: string, value: string) => void
  confirm: (card: AssistantCard) => Promise<void>
  dismiss: (card: AssistantCard) => void
}

export const AssistantContext = createContext<AssistantApi | null>(null)

/** null when the assistant is not mounted (AI is not configured): callers render nothing. */
export function useAssistant(): AssistantApi | null {
  return useContext(AssistantContext)
}
