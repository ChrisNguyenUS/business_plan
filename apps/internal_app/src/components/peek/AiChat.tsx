'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { applyRecordAIProposal, askRecordAI } from '@/actions/ai-chat'
import type { ChatProposal } from '@/lib/ai/chat'

// Ask about the open record. The conversation lives in this component only
// (nothing is stored); the panel keys it by record, so another record starts fresh.

const STARTERS = ['Tóm tắt hồ sơ', 'Còn thiếu gì?', 'Việc tiếp theo?']

interface Turn {
  role: 'user' | 'assistant'
  content: string
  proposals?: ChatProposal[]
}

/** A card is open until it is saved or dismissed; a failed save keeps it open with the reason. */
type CardState = { status: 'saved' } | { status: 'dismissed' } | { status: 'error'; message: string } | { status: 'busy' }

export function AiChat({ peek }: { peek: string }) {
  const router = useRouter()
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cards, setCards] = useState<Record<string, CardState>>({})

  async function send(content: string) {
    const message = content.trim()
    if (message === '' || pending) return
    const next: Turn[] = [...turns, { role: 'user', content: message }]
    setTurns(next)
    setText('')
    setError(null)
    setPending(true)
    try {
      const result = await askRecordAI(
        peek,
        next.map(({ role, content: c }) => ({ role, content: c }))
      )
      if (!result.ok) {
        setError(result.error)
      } else {
        setTurns((t) => [...t, { role: 'assistant', content: result.value.reply, proposals: result.value.proposals }])
      }
    } catch {
      setError('Could not reach the assistant. Try again.')
    } finally {
      setPending(false)
    }
  }

  async function confirm(key: string, proposal: ChatProposal) {
    setCards((c) => ({ ...c, [key]: { status: 'busy' } }))
    try {
      const result = await applyRecordAIProposal(peek, proposal.payload)
      if (result.ok) {
        setCards((c) => ({ ...c, [key]: { status: 'saved' } }))
        router.refresh()
      } else {
        setCards((c) => ({ ...c, [key]: { status: 'error', message: result.error } }))
      }
    } catch {
      setCards((c) => ({ ...c, [key]: { status: 'error', message: 'Could not save. Try again.' } }))
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void send(text)
    }
  }

  return (
    <div className="flex min-h-[60vh] flex-col gap-3 p-4">
      <div className="flex-1 space-y-3">
        {turns.length === 0 && (
          <div className="space-y-2">
            <p className="text-sm text-fg-tertiary">Ask about this record. Changes are only suggestions until you confirm them.</p>
            <div className="flex flex-wrap gap-1.5">
              {STARTERS.map((s) => (
                <Button key={s} type="button" variant="outline" size="sm" onClick={() => void send(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        )}
        {turns.map((turn, i) => (
          <div key={i} className={turn.role === 'user' ? 'flex justify-end' : 'space-y-2'}>
            {turn.content !== '' && (
              <p
                className={
                  turn.role === 'user'
                    ? 'max-w-[85%] rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-wrap text-fg'
                    : 'text-sm whitespace-pre-wrap text-fg'
                }
              >
                {turn.content}
              </p>
            )}
            {turn.proposals?.map((p) => {
              const key = `${i}:${p.id}`
              const state = cards[key]
              if (state?.status === 'dismissed') return null
              return (
                <div key={key} className="space-y-1.5 rounded-lg border border-line bg-background p-3 text-sm">
                  <p className="font-medium text-fg">{p.label}</p>
                  {p.before !== '' ? (
                    <p className="text-fg-secondary">
                      <span className="text-fg-tertiary">{p.before}</span> → <span className="text-fg">{p.after}</span>
                    </p>
                  ) : (
                    <p className="whitespace-pre-wrap text-fg">{p.after}</p>
                  )}
                  {state?.status === 'saved' ? (
                    <p className="text-xs text-fg-tertiary">Saved</p>
                  ) : (
                    <>
                      {state?.status === 'error' && (
                        <p role="alert" className="text-xs text-destructive">
                          {state.message}
                        </p>
                      )}
                      <div className="flex gap-1.5">
                        <Button type="button" size="sm" disabled={state?.status === 'busy'} onClick={() => void confirm(key, p)}>
                          Confirm
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={state?.status === 'busy'}
                          onClick={() => setCards((c) => ({ ...c, [key]: { status: 'dismissed' } }))}
                        >
                          Dismiss
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        ))}
        {pending && (
          <p aria-label="Thinking" className="text-sm text-fg-tertiary">
            …
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void send(text)
        }}
        className="space-y-2"
      >
        <textarea
          aria-label="Message"
          rows={2}
          maxLength={2000}
          value={text}
          placeholder="Ask about this record…"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-fg-tertiary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <Button type="submit" size="sm" disabled={pending || text.trim() === ''}>
          Send
        </Button>
      </form>
    </div>
  )
}
