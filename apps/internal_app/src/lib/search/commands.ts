import { buildNav } from '@/components/layout/nav-config'
import { en, type Dictionary } from '@/i18n/en'

export interface AppCommand {
  id: string
  label: string
  href: string
  group: 'Go to' | 'Create'
}

export const NEW_TASK_HREF = '/dashboard?add=task'

function createCommands(t: Dictionary['command']): AppCommand[] {
  return [
    { id: 'new-client', label: t.newClient, href: '/clients/new', group: 'Create' },
    { id: 'new-case', label: t.newCase, href: '/cases/new', group: 'Create' },
    { id: 'new-eb3', label: t.newEb3, href: '/eb3/new', group: 'Create' },
    { id: 'new-task', label: t.newTask, href: NEW_TASK_HREF, group: 'Create' },
  ]
}

/** The sidebar's pages for this viewer (same role filter) plus the create commands. */
export function buildCommands({ isAdmin, t = en }: { isAdmin: boolean; t?: Dictionary }): AppCommand[] {
  const pages = buildNav({ isAdmin, pendingDeletions: 0, labels: t.nav }).flatMap((group) =>
    group.items.map((item): AppCommand => ({ id: `go:${item.href}`, label: item.label, href: item.href, group: 'Go to' }))
  )
  return [...pages, ...createCommands(t.command)]
}

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
}

export function filterCommands(commands: AppCommand[], term: string): AppCommand[] {
  const needle = fold(term.trim())
  if (!needle) return commands
  return commands.filter((command) => fold(command.label).includes(needle))
}
