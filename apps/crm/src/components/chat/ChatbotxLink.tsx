import { ExternalLink } from 'lucide-react'
import { vi } from '@/i18n/vi'

/** "Mở trong ChatbotX": new tab, nothing rendered when there is no link (workspace not configured, or no conversation yet). */
export function ChatbotxLink({ url, name }: { url: string | null; name?: string }) {
  if (!url) return null
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={name ? vi.chat.openInChatbotxFor(name) : undefined}
      className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-neutral-200 bg-white px-3 text-sm font-medium text-neutral-800 hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
    >
      <ExternalLink className="size-3.5" aria-hidden /> {vi.chat.openInChatbotx}
    </a>
  )
}
