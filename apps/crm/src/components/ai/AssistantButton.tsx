'use client'

import { Sparkles } from 'lucide-react'
import { vi } from '@/i18n/vi'
import { useAssistant } from './AssistantProvider'

const STYLES = {
  sidebar: 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900',
  header: 'flex size-11 shrink-0 items-center justify-center rounded-full text-brand-700 hover:bg-brand-50',
} as const

export function AssistantButton({ variant }: { variant: keyof typeof STYLES }) {
  const assistant = useAssistant()
  if (!assistant) return null
  return (
    <button
      type="button"
      aria-label={vi.ai.open}
      aria-keyshortcuts="Meta+J Control+J"
      onClick={() => assistant.setOpen(true)}
      className={STYLES[variant]}
    >
      <Sparkles className="size-5 text-brand-600" aria-hidden />
      {variant === 'sidebar' && (
        <>
          <span className="flex-1 text-left">{vi.ai.open}</span>
          <kbd className="text-xs font-normal text-neutral-400">{vi.ai.shortcut}</kbd>
        </>
      )}
    </button>
  )
}
