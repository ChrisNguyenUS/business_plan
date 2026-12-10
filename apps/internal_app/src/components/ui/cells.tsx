'use client'

import Link from 'next/link'
import { useLang } from '@/i18n/client'
import { formatTimeAgo } from '@/i18n/format'
import { PeekLink } from '@/components/peek/PeekLink'
import type { Peek } from '@/lib/peek/param'

/** First column: initials avatar + name, linking to the record (or its side panel when `peek` is set). */
export function NameCell({
  href,
  name,
  initials,
  sub,
  peek,
}: {
  href: string
  name: string
  initials: string
  sub?: string
  peek?: Peek
}) {
  const className = 'group/name flex min-w-0 items-center gap-2'
  const title = sub ? `${name} · ${sub}` : name
  const content = (
    <>
      <span
        aria-hidden
        className="flex size-5 shrink-0 items-center justify-center rounded-sm bg-brand text-[10px] font-semibold text-white"
      >
        {initials || '?'}
      </span>
      <span className="truncate font-medium text-fg group-hover/name:underline">{name}</span>
      {sub && <span className="truncate text-xs text-fg-tertiary">{sub}</span>}
    </>
  )
  return peek ? (
    <PeekLink href={href} peek={peek} className={className} title={title}>
      {content}
    </PeekLink>
  ) : (
    <Link href={href} className={className} title={title}>
      {content}
    </Link>
  )
}

/** "3d ago" in muted text; an em dash when there is no date. */
export function DateCell({ value }: { value: string | null | undefined }) {
  const lang = useLang()
  if (!value) return <MutedText>—</MutedText>
  return (
    <time dateTime={value} title={new Date(value).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US')} className="text-fg-tertiary">
      {formatTimeAgo(value, lang)}
    </time>
  )
}

export function MutedText({ children }: { children: React.ReactNode }) {
  return <span className="text-fg-tertiary">{children}</span>
}
