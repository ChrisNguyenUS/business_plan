'use client'

import { useRef } from 'react'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { AssistantCardView } from './AssistantCardView'
import { useAssistant } from './assistant-context'

const STARTERS = [
  { label: 'Tạo khách mới từ note', text: 'Tạo khách mới từ note sau:\n' },
  { label: 'Tạo task', text: 'Nhắc tôi ' },
  { label: 'Tìm khách', text: 'Tìm khách ' },
]

export function AssistantSheet() {
  const a = useAssistant()
  const box = useRef<HTMLTextAreaElement>(null)
  if (!a) return null

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void a!.send(a!.draft)
    }
  }

  return (
    <Sheet open={a.open} onOpenChange={a.setOpen}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          box.current?.focus()
        }}
        className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
      >
        <header className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Sparkles className="size-4 text-fg-tertiary" aria-hidden />
          <SheetTitle className="flex-1 text-sm">AI Assistant</SheetTitle>
          <SheetDescription className="sr-only">Ask in plain words. Changes are saved only after you press Create.</SheetDescription>
          <Button type="button" variant="ghost" size="xs" onClick={a.newChat} disabled={a.pending}>
            New chat
          </Button>
          <Button type="button" variant="ghost" size="xs" onClick={() => a.setOpen(false)} aria-label="Close">
            ✕
          </Button>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {a.turns.length === 0 && (
            <div className="space-y-2">
              <p className="text-sm text-fg-tertiary">Nói bằng tiếng Việt hoặc English. Thay đổi chỉ được lưu sau khi bạn bấm Create.</p>
              <div className="flex flex-wrap gap-1.5">
                {STARTERS.map((s) => (
                  <Button
                    key={s.label}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      a.setDraft(s.text)
                      box.current?.focus()
                    }}
                  >
                    {s.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {a.turns.map((turn) =>
            turn.hidden ? null : (
              <div key={turn.id} className={turn.role === 'user' ? 'flex justify-end' : 'space-y-2'}>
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
            )
          )}
          {a.pending && (
            <p aria-label="Thinking" className="text-sm text-fg-tertiary">
              …
            </p>
          )}
          {a.error && (
            <p role="alert" className="text-sm text-destructive">
              {a.error}
            </p>
          )}
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            void a.send(a.draft)
          }}
          className="space-y-2 border-t border-line p-4"
        >
          <textarea
            ref={box}
            aria-label="Message"
            rows={3}
            maxLength={2000}
            value={a.draft}
            placeholder="Ví dụ: tạo khách mới chị Lan 713 555 0100…"
            onChange={(event) => a.setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-fg-tertiary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <Button type="submit" size="sm" disabled={a.pending || a.draft.trim() === ''}>
            Send
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  )
}
