import { buildNav } from '@/components/layout/nav-config'

export interface AppCommand {
  id: string
  label: string
  href: string
  group: 'Go to' | 'Create'
}

export const NEW_TASK_HREF = '/dashboard?add=task'

const CREATE: AppCommand[] = [
  { id: 'new-client', label: 'New client', href: '/clients/new', group: 'Create' },
  { id: 'new-case', label: 'New case', href: '/cases/new', group: 'Create' },
  { id: 'new-eb3', label: 'New EB-3 case', href: '/eb3/new', group: 'Create' },
  { id: 'new-task', label: 'New task', href: NEW_TASK_HREF, group: 'Create' },
]

/** The sidebar's pages for this viewer (same role filter) plus the create commands. */
export function buildCommands({ isAdmin }: { isAdmin: boolean }): AppCommand[] {
  const pages = buildNav({ isAdmin, pendingDeletions: 0 }).flatMap((group) =>
    group.items.map((item): AppCommand => ({ id: `go:${item.href}`, label: item.label, href: item.href, group: 'Go to' }))
  )
  return [...pages, ...CREATE]
}

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
}

export function filterCommands(commands: AppCommand[], term: string): AppCommand[] {
  const needle = fold(term.trim())
  if (!needle) return commands
  return commands.filter((command) => fold(command.label).includes(needle))
}
