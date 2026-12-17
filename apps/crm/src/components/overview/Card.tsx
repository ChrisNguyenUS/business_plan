import type { LucideIcon } from 'lucide-react'

/** White dashboard card with an icon title. */
export function Card({ icon: Icon, title, hint, right, children, className = '' }: { icon?: LucideIcon; title: string; hint?: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`flex min-w-0 flex-col rounded-xl border border-neutral-200 bg-white p-4 shadow-[0_1px_2px_rgb(0_0_0/0.03)] md:p-5 ${className}`}>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {Icon && (
            <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-violet-50 text-violet-600">
              <Icon className="size-4" aria-hidden />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-neutral-900">{title}</h2>
            {hint && <p className="text-xs text-neutral-500">{hint}</p>}
          </div>
        </div>
        {right}
      </header>
      {children}
    </section>
  )
}

export function CardEmpty({ text }: { text: string }) {
  return <p className="flex flex-1 items-center justify-center rounded-lg bg-neutral-50 px-4 py-10 text-center text-sm text-neutral-500">{text}</p>
}
