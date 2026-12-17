import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'

/** Short message + optional action, instead of a blank box. */
export function EmptyState({ icon: Icon, title, action }: { icon: LucideIcon; title: string; action?: { href: string; label: string } }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-violet-50 text-violet-600">
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="max-w-sm text-sm text-neutral-600">{title}</p>
      {action && (
        <Link href={action.href} className="flex min-h-10 items-center rounded-[10px] border border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-800 hover:border-violet-200 hover:bg-violet-50 hover:text-violet-700">
          {action.label}
        </Link>
      )}
    </div>
  )
}
