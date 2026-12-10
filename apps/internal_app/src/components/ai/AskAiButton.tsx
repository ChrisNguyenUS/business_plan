'use client'

import { Sparkles } from 'lucide-react'
import { cn } from 'cn'
import { useAssistant } from './assistant-context'

/** Opens the assistant (optionally with text already in the box). Renders nothing when AI is not set up. */
export function AskAiButton({
  prefill,
  label,
  className,
  hint,
  iconOnly = false,
}: {
  prefill?: string
  label: string
  className?: string
  /** Keyboard hint shown at the right, e.g. ⌘J. */
  hint?: string
  iconOnly?: boolean
}) {
  const assistant = useAssistant()
  if (!assistant) return null
  return (
    <button
      type="button"
      onClick={() => assistant.openAssistant(prefill)}
      aria-label={iconOnly ? label : undefined}
      aria-keyshortcuts={hint ? 'Meta+J Control+J' : undefined}
      className={cn('flex items-center gap-2 outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
    >
      <Sparkles className="size-3.5 shrink-0" aria-hidden />
      {!iconOnly && <span className="flex-1 text-left">{label}</span>}
      {!iconOnly && hint && <kbd className="hidden font-mono text-[10px] text-fg-tertiary md:inline">{hint}</kbd>}
    </button>
  )
}
