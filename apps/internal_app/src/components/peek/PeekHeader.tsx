'use client'

import Link from 'next/link'
import { ArrowUpRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SheetClose, SheetTitle } from '@/components/ui/sheet'
import { FavoriteButton } from '@/components/views/FavoriteButton'
import type { FavoriteKind } from '@/lib/views/query'
import { useT } from '@/i18n/client'

export function PeekHeader({
  title,
  sub,
  href,
  favorite,
  children,
}: {
  title: string
  sub?: string | null
  href: string
  favorite: { kind: Exclude<FavoriteKind, 'view'>; target: string; initial: boolean }
  children?: React.ReactNode
}) {
  const t = useT().peek
  return (
    <div className="sticky top-0 z-10 flex items-start gap-1 border-b border-line bg-popover px-4 py-3">
      <div className="min-w-0 flex-1">
        <SheetTitle className="truncate text-base font-semibold text-fg">{title}</SheetTitle>
        {sub && <p className="truncate text-xs text-fg-tertiary">{sub}</p>}
        {children && <div className="mt-1.5 flex flex-wrap items-center gap-1.5">{children}</div>}
      </div>
      <FavoriteButton kind={favorite.kind} target={favorite.target} initial={favorite.initial} />
      <Button asChild variant="ghost" size="icon-sm">
        <Link href={href} aria-label={t.openFullPage} title={t.openFullPage}>
          <ArrowUpRight aria-hidden />
        </Link>
      </Button>
      <SheetClose asChild>
        <Button variant="ghost" size="icon-sm" aria-label={t.closePanel} title={t.closeHint}>
          <X aria-hidden />
        </Button>
      </SheetClose>
    </div>
  )
}
