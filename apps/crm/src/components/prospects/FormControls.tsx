// apps/crm/src/components/prospects/FormControls.tsx
// Shared by the new-prospect form and the inline-edit cards of the prospect page.
import type { LucideIcon } from 'lucide-react'
import { ChevronDown } from 'lucide-react'

export const control =
  'h-10 w-full rounded-[10px] border bg-white text-sm text-neutral-900 outline-none transition-colors placeholder:text-neutral-400 focus:ring-3'
export const ok = 'border-neutral-200 hover:border-neutral-300 focus:border-brand-500 focus:ring-brand-500/15'
export const bad = 'border-red-400 focus:border-red-500 focus:ring-red-500/15'


export function Field({ label, name, error, required, className, children }: { label: string; name: string; error?: string; required?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ''}`}>
      <label htmlFor={name} className="text-[13px] font-medium text-neutral-700">
        {label}
        {required && <span className="ml-0.5 text-red-500" aria-hidden>*</span>}
      </label>
      {children}
      {error && <p id={`${name}-error`} className="text-xs text-red-600">{error}</p>}
    </div>
  )
}

/** Input with an optional leading icon; error state and aria wiring come from `error`. */
export function TextInput({ name, error, icon: Icon, className, ...props }: { name: string; error?: string; icon?: LucideIcon } & React.ComponentProps<'input'>) {
  return (
    <div className="relative">
      {Icon && <Icon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />}
      <input
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        className={`${control} ${error ? bad : ok} ${Icon ? 'pl-9' : 'pl-3'} pr-3 ${className ?? ''}`}
        {...props}
      />
    </div>
  )
}

export function Select({ name, error, icon: Icon, children, ...props }: { name: string; error?: string; icon?: LucideIcon } & React.ComponentProps<'select'>) {
  return (
    <div className="relative">
      {Icon && <Icon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />}
      <select
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        className={`${control} ${error ? bad : ok} ${Icon ? 'pl-9' : 'pl-3'} appearance-none pr-8`}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
    </div>
  )
}
