import * as React from 'react'
import { cva } from 'class-variance-authority'
import { cn } from 'cn'
import type { ChipTone } from '@/lib/ui/chip-tones'

const chipVariants = cva(
  'inline-flex h-5 max-w-full items-center gap-1 rounded-sm px-1.5 text-xs font-medium whitespace-nowrap',
  {
    variants: {
      tone: {
        gray: 'bg-[#f1f1f1] text-[#666666]',
        teal: 'bg-brand-soft text-primary',
        blue: 'bg-[#e9eefd] text-[#2f4fc4]',
        sky: 'bg-[#e6f4fb] text-[#1f6f96]',
        amber: 'bg-[#fff4e0] text-[#9a5b00]',
        red: 'bg-danger-soft text-[#b83b37]',
        green: 'bg-[#e6f6ea] text-[#1f7a3a]',
        purple: 'bg-[#f1ebfd] text-[#6b3fc4]',
      },
      solid: { true: 'text-white', false: '' },
    },
    compoundVariants: [
      { tone: 'red', solid: true, className: 'bg-[#d4544f] text-white' },
      { tone: 'green', solid: true, className: 'bg-[#2f9e53] text-white' },
      { tone: 'teal', solid: true, className: 'bg-primary text-white' },
    ],
    defaultVariants: { tone: 'gray', solid: false },
  }
)

export interface ChipProps extends React.ComponentProps<'span'> {
  tone?: ChipTone
  /** Filled background, white text. Used for final states (approved, denied). */
  solid?: boolean
  /** Small round dot before the label, as on Twenty status chips. */
  dot?: boolean
}

export function Chip({ tone = 'gray', solid = false, dot = false, className, children, ...props }: ChipProps) {
  return (
    <span data-slot="chip" data-tone={tone} className={cn(chipVariants({ tone, solid }), className)} {...props}>
      {dot && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />}
      <span className="truncate">{children}</span>
    </span>
  )
}
