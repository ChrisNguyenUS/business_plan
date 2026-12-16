'use client'

import { useEffect, useRef } from 'react'
import { SendHorizontal } from 'lucide-react'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { visibleTurns } from '@/lib/ai/continue'
import { vi } from '@/i18n/vi'
import { useAssistant, type AssistantApi } from './AssistantProvider'
import { AssistantCardView } from './AssistantCardView'

const BUBBLE = 'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm leading-snug'

function Messages({ a }: { a: AssistantApi }) {
  const visible = visibleTurns(a.turns)
  return (
    <div className="flex flex-col gap-3">
      {visible.map((turn) => {
        const mine = turn.role === 'user'
        return (
          <div key={turn.id} className={`flex flex-col gap-2 ${mine ? 'items-end' : 'items-start'}`}>
            {turn.content !== '' && (
              <p className={`${BUBBLE} ${mine ? 'rounded-br-md bg-violet-600 text-white' : 'rounded-bl-md bg-neutral-100 text-neutral-900'}`}>{turn.content}</p>
            )}
            {turn.cards?.map((card) => (
              <AssistantCardView key={card.id} card={card} />
            ))}
          </div>
        )
      })}
      {a.busy && (
        <p role="status" className={`${BUBBLE} rounded-bl-md bg-neutral-100 text-neutral-500`}>
          {vi.ai.thinking}
        </p>
      )}
      {a.error && (
        <p role="alert" className="px-1 text-sm text-red-600">
          {a.error}
        </p>
      )}
    </div>
  )
}

export function AssistantSheet() {
  const a = useAssistant()
  const end = useRef<HTMLDivElement>(null)
  const turnCount = a?.turns.length ?? 0
  const busy = a?.busy ?? false
  const error = a?.error ?? null

  // Keep the newest message in view.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [turnCount, busy, error, a?.open])

  if (!a) return null
  const empty = visibleTurns(a.turns).length === 0 && !a.busy

  return (
    <Sheet open={a.open} onOpenChange={a.setOpen}>
      <SheetContent
        aria-label={vi.ai.title}
        aria-describedby={undefined}
        className="gap-0 pb-[env(safe-area-inset-bottom)] data-[side=right]:w-full data-[side=right]:sm:max-w-none data-[side=right]:md:max-w-md"
      >
        <SheetHeader className="border-b pr-14">
          <SheetTitle>{vi.ai.title}</SheetTitle>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-4">
          {empty && <p className="px-2 pt-6 text-center text-sm text-neutral-500">{vi.ai.hint}</p>}
          <Messages a={a} />
          <div ref={end} />
        </div>
        <form
          className="flex items-end gap-2 border-t p-3"
          onSubmit={(event) => {
            event.preventDefault()
            void a.send(a.draft)
          }}
        >
          <textarea
            aria-label={vi.ai.placeholder}
            rows={2}
            maxLength={2000}
            value={a.draft}
            disabled={a.busy}
            placeholder={a.busy ? vi.ai.thinking : vi.ai.placeholder}
            onChange={(event) => a.setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void a.send(a.draft)
              }
            }}
            className="max-h-32 min-h-11 flex-1 resize-none rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-base disabled:opacity-60"
          />
          <button
            type="submit"
            aria-label={vi.ai.send}
            disabled={a.busy || a.draft.trim() === ''}
            className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white disabled:opacity-40"
          >
            <SendHorizontal className="size-5" aria-hidden />
          </button>
        </form>
      </SheetContent>
    </Sheet>
  )
}
