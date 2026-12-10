import Link from 'next/link'
import { Fragment } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ChevronRight } from 'lucide-react'
import { cn } from 'cn'

export interface Crumb {
  label: string
  href: string
}

/**
 * Top bar of a page, Twenty style: icon + title (or breadcrumb) on the left,
 * page actions on the right.
 *
 * The app layout pads page content with p-6; the header cancels that padding
 * (-mx-6 -mt-6) so it runs edge to edge. `flush` drops the bottom margin for
 * list pages, whose ViewBar sits directly under the header.
 */
export function PageHeader({
  icon: Icon,
  title,
  breadcrumb = [],
  actions,
  flush = false,
  navLabel = 'Breadcrumb',
}: {
  icon: LucideIcon
  title: string
  breadcrumb?: Crumb[]
  actions?: React.ReactNode
  flush?: boolean
  /** Screen-reader name of the breadcrumb; server pages may pass the translated word. */
  navLabel?: string
}) {
  return (
    <header
      className={cn(
        '-mx-6 -mt-6 flex h-11 items-center justify-between gap-4 border-b border-line px-4',
        flush ? 'mb-0' : 'mb-6'
      )}
    >
      <nav aria-label={navLabel} className="flex min-w-0 items-center gap-1.5 text-sm">
        <Icon className="size-4 shrink-0 text-fg-tertiary" strokeWidth={1.6} aria-hidden />
        {breadcrumb.map((crumb) => (
          <Fragment key={crumb.href}>
            <Link href={crumb.href} className="shrink-0 text-fg-tertiary hover:text-fg">
              {crumb.label}
            </Link>
            <ChevronRight className="size-3.5 shrink-0 text-fg-light" aria-hidden />
          </Fragment>
        ))}
        <h1 className="truncate font-medium text-fg">{title}</h1>
      </nav>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  )
}
