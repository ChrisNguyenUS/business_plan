import { recordHref, type TaskLink } from './types'

/** Where a bell row leads. task_due rows open the task's record, or the Dashboard when it has none or is gone. */
export function notificationHref(
  n: { type: string; entity_id: string | null },
  links: Map<string, TaskLink | null>
): string | null {
  if (n.type !== 'task_due') return null
  const link = n.entity_id ? links.get(n.entity_id) : null
  return link ? recordHref(link) : '/dashboard'
}
