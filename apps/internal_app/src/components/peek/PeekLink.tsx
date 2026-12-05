'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { peekHref, type Peek } from '@/lib/peek/param'

/**
 * The record name in a list. Its href is the full page, so Cmd/Ctrl-click,
 * middle-click and "open in new tab" still open it; a plain click opens the
 * side panel over the list instead.
 */
export function PeekLink({
  href,
  peek,
  className,
  title,
  draggable,
  children,
}: {
  href: string
  peek: Peek
  className?: string
  title?: string
  draggable?: boolean
  children: React.ReactNode
}) {
  const router = useRouter()
  return (
    <Link
      href={href}
      className={className}
      title={title}
      draggable={draggable}
      onClick={(event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        router.push(peekHref(window.location.pathname, window.location.search, peek), { scroll: false })
      }}
    >
      {children}
    </Link>
  )
}
