import Link from 'next/link'
import { Check } from 'lucide-react'
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'

/** One choice in a URL-driven menu: picking it navigates to `href`. */
export interface LinkOption {
  label: string
  href: string
  active: boolean
  count?: number
}

export interface LinkOptionGroup {
  label?: string
  options: LinkOption[]
}

/**
 * Menu items for URL filters. The URL stays the single source of truth: each
 * item is a plain link, so the server page re-reads searchParams as before.
 */
export function LinkMenuItems({ groups }: { groups: LinkOptionGroup[] }) {
  return groups.map((group, index) => (
    <DropdownMenuGroup key={group.label ?? index}>
      {index > 0 && <DropdownMenuSeparator />}
      {group.label && <DropdownMenuLabel>{group.label}</DropdownMenuLabel>}
      {group.options.map((option) => (
        <DropdownMenuItem key={option.href + option.label} asChild>
          <Link href={option.href} aria-current={option.active ? 'page' : undefined}>
            <Check className={option.active ? 'text-primary' : 'invisible'} aria-hidden />
            <span className="flex-1">{option.label}</span>
            {option.count !== undefined && (
              <span className="text-xs text-fg-tertiary tabular-nums">{option.count}</span>
            )}
          </Link>
        </DropdownMenuItem>
      ))}
    </DropdownMenuGroup>
  ))
}
