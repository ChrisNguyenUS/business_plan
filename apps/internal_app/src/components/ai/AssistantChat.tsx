'use client'

import { useEffect, useRef } from 'react'
import { Minus, SendHorizontal, Sparkles, SquarePen, X } from 'lucide-react'
import { cn } from 'cn'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { AssistantCardView } from './AssistantCardView'
import { visibleTurns } from '@/lib/ai/assistant/continue'
import { useAssistant, type AssistantApi } from './assistant-context'

const STARTERS = [
  { label: 'Tạo khách mới từ note', text: 'Tạo khách mới từ note sau:\n' },
  { label: 'Tạo task', text: 'Nhắc tôi ' },
  { label: 'Tìm khách', text: 'Tìm khách ' },
]

const BUBBLE = 'max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-snug whitespace-pre-wrap break-words'

function Avatar({ className }: { className?: string }) {
  return (
    <span className={cn('flex shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground', className)} aria-hidden>
      <Sparkles className="size-1/2" />
    </span>
  )
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={onClick}
          disabled={disabled}
          className="flex size-8 items-center justify-center rounded-full text-primary outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}

function Messages({ a }: { a: AssistantApi }) {
  const visible = visibleTurns(a.turns)
  const lastRole = visible.length > 0 ? visible[visible.length - 1].role : null
  return (
    <>
      {visible.map((turn, i) => {
        const mine = turn.role === 'user'
        const first = visible[i - 1]?.role !== turn.role
        return (
          <div key={turn.id} className={cn('flex gap-2', mine ? 'justify-end' : 'justify-start', i === 0 ? '' : first ? 'mt-3' : 'mt-0.5')}>
            {!mine && (first ? <Avatar className="mt-auto size-7" /> : <span className="size-7 shrink-0" aria-hidden />)}
            <div className={cn('flex min-w-0 flex-col gap-1', mine ? 'items-end' : 'flex-1 items-start')}>
              {turn.content !== '' && (
                <p className={cn(BUBBLE, mine ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md bg-muted text-fg')}>{turn.content}</p>
              )}
              {turn.cards?.map((card) => (
                <AssistantCardView
                  key={card.id}
                  card={card}
                  state={a.cardStates[card.id]}
                  edits={a.edits[card.id] ?? {}}
                  onEdit={(key, value) => a.setEdit(card.id, key, value)}
                  onConfirm={() => void a.confirm(card)}
                  onDismiss={() => a.dismiss(card)}
                />
              ))}
            </div>
          </div>
        )
      })}
      {a.pending && (
        <div role="status" aria-label="Thinking" className={cn('flex gap-2', lastRole === 'assistant' ? 'mt-0.5' : 'mt-3')}>
          <Avatar className="mt-auto size-7" />
          <div className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-muted px-3 py-3">
            {[0, 150, 300].map((delay) => (
              <span key={delay} className="size-1.5 animate-bounce rounded-full bg-fg-tertiary" style={{ animationDelay: `${delay}ms` }} />
            ))}
          </div>
        </div>
      )}
      {a.error && (
        <p role="alert" className="mt-2 px-1 text-xs text-destructive">
          {a.error}
        </p>
      )}
    </>
  )
}

function ChatWindow({ a }: { a: AssistantApi }) {
  const box = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)

  // Focus the composer when the window opens.
  useEffect(() => {
    box.current?.focus()
  }, [])

  // Grow the composer with its text, up to about five lines.
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`
  }, [a.draft])

  // Keep the newest message in view.
  const shown = a.turns.length
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [shown, a.pending, a.error])

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void a.send(a.draft)
    }
  }

  const empty = visibleTurns(a.turns).length === 0 && !a.pending

  return (
    <TooltipProvider delayDuration={300}>
      <div
        role="dialog"
        aria-label="AI Assistant"
        aria-describedby="assistant-desc"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            a.setOpen(false)
          }
        }}
        className="animate-in fade-in-0 slide-in-from-bottom-4 fixed inset-0 z-50 flex flex-col overflow-hidden border-line bg-background shadow-2xl duration-200 sm:inset-auto sm:right-4 sm:bottom-4 sm:h-[min(600px,80vh)] sm:w-[380px] sm:rounded-2xl sm:border"
      >
        <header className="flex items-center gap-2.5 border-b border-line px-3 py-2.5">
          <Avatar className="size-9" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-semibold text-fg">AI Assistant</p>
            <p className="flex items-center gap-1 text-xs text-fg-tertiary">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
              Đang hoạt động
            </p>
          </div>
          <p id="assistant-desc" className="sr-only">
            Ask in plain words. Changes are saved only after you press Create.
          </p>
          <IconButton label="New chat" onClick={a.newChat} disabled={a.pending}>
            <SquarePen className="size-4" aria-hidden />
          </IconButton>
          <IconButton label="Minimize" onClick={() => a.setOpen(false)}>
            <Minus className="size-4" aria-hidden />
          </IconButton>
          <IconButton label="Close" onClick={() => a.setOpen(false)}>
            <X className="size-4" aria-hidden />
          </IconButton>
        </header>

        <div className="flex-1 overflow-y-auto px-3 py-4">
          {empty && (
            <div className="flex flex-col items-center gap-2 px-4 pt-6 text-center">
              <Avatar className="size-14" />
              <p className="text-sm font-semibold text-fg">AI Assistant</p>
              <p className="text-sm text-fg-tertiary">Nói bằng tiếng Việt hoặc English. Thay đổi chỉ được lưu sau khi bạn bấm Create.</p>
            </div>
          )}
          <Messages a={a} />
          <div ref={end} />
        </div>

        <div className="border-t border-line px-3 pt-2 pb-3">
          {empty && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {STARTERS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => {
                    a.setDraft(s.text)
                    box.current?.focus()
                  }}
                  className="rounded-full border border-primary/30 px-3 py-1 text-xs text-primary outline-none hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void a.send(a.draft)
            }}
            className="flex items-end gap-2"
          >
            <div className="flex min-h-9 flex-1 items-center rounded-3xl bg-muted px-3.5 py-1.5 focus-within:ring-2 focus-within:ring-ring/50">
              <textarea
                ref={box}
                aria-label="Message"
                rows={1}
                maxLength={2000}
                value={a.draft}
                placeholder="Aa — ví dụ: tạo khách mới chị Lan 713 555 0100…"
                onChange={(event) => a.setDraft(event.target.value)}
                onKeyDown={onKeyDown}
                className="max-h-28 w-full resize-none bg-transparent text-sm leading-5 outline-none placeholder:text-fg-tertiary"
              />
            </div>
            <button
              type="submit"
              aria-label="Send"
              disabled={a.pending || a.draft.trim() === ''}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-40"
            >
              <SendHorizontal className="size-4" aria-hidden />
            </button>
          </form>
        </div>
      </div>
    </TooltipProvider>
  )
}

export function AssistantChat() {
  const a = useAssistant()
  if (!a) return null
  if (a.open) return <ChatWindow a={a} />
  return (
    <button
      type="button"
      aria-label="Mở AI Assistant"
      aria-keyshortcuts="Meta+J Control+J"
      onClick={() => a.openAssistant()}
      className="fixed right-4 bottom-4 z-50 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg outline-none transition-transform hover:scale-105 hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none"
    >
      <Sparkles className="size-6" aria-hidden />
    </button>
  )
}
