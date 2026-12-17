// apps/crm/src/components/ui/tip.tsx
// Small hover / keyboard-focus tooltip for icon buttons. CSS only: no provider,
// no portal. `align="end"` keeps it inside the right edge of a table.
export function Tip({ label, align = 'center', wrap = false, children }: { label: string; align?: 'center' | 'end'; wrap?: boolean; children: React.ReactNode }) {
  const pos = align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2'
  const width = wrap ? 'w-56 whitespace-normal text-left leading-snug' : 'whitespace-nowrap'
  return (
    <span className="group/tip relative inline-flex">
      {children}
      <span
        aria-hidden
        className={`pointer-events-none absolute bottom-full z-30 mb-1.5 rounded-md bg-neutral-900 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-sm transition-opacity delay-150 group-hover/tip:opacity-100 group-has-[:focus-visible]/tip:opacity-100 ${pos} ${width}`}
      >
        {label}
      </span>
    </span>
  )
}
