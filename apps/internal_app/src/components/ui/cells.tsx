import Link from 'next/link'
import { timeAgo } from '@/lib/utils'

/** First column: initials avatar + name, linking to the record. */
export function NameCell({
  href,
  name,
  initials,
  sub,
}: {
  href: string
  name: string
  initials: string
  sub?: string
}) {
  return (
    <Link href={href} className="group/name flex min-w-0 items-center gap-2" title={sub ? `${name} · ${sub}` : name}>
      <span
        aria-hidden
        className="flex size-5 shrink-0 items-center justify-center rounded-sm bg-brand text-[10px] font-semibold text-white"
      >
        {initials || '?'}
      </span>
      <span className="truncate font-medium text-fg group-hover/name:underline">{name}</span>
      {sub && <span className="truncate text-xs text-fg-tertiary">{sub}</span>}
    </Link>
  )
}

/** "3d ago" in muted text; an em dash when there is no date. */
export function DateCell({ value }: { value: string | null | undefined }) {
  if (!value) return <MutedText>—</MutedText>
  return (
    <time dateTime={value} title={new Date(value).toLocaleString('en-US')} className="text-fg-tertiary">
      {timeAgo(value)}
    </time>
  )
}

export function MutedText({ children }: { children: React.ReactNode }) {
  return <span className="text-fg-tertiary">{children}</span>
}
