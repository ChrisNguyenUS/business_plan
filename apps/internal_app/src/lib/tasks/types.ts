// Shapes shared by the task db layer, actions and panels. Pure.

export const TASK_LINK_KINDS = ['case', 'client', 'eb3'] as const
export type TaskLinkKind = (typeof TASK_LINK_KINDS)[number]

export interface TaskLink {
  kind: TaskLinkKind
  id: string
}

export interface TaskRecord extends TaskLink {
  label: string
}

export interface TaskRow {
  id: string
  title: string
  due_on: string | null
  done_at: string | null
  record: TaskRecord | null
}

export const LINK_COLUMN: Record<TaskLinkKind, 'case_id' | 'client_id' | 'eb3_case_id'> = {
  case: 'case_id',
  client: 'client_id',
  eb3: 'eb3_case_id',
}

const LINK_PATH: Record<TaskLinkKind, string> = { case: '/cases', client: '/clients', eb3: '/eb3' }

export function recordHref(link: TaskLink): string {
  return `${LINK_PATH[link.kind]}/${link.id}`
}

export const TASK_FIELDS = ['title', 'due_on'] as const
export type TaskField = (typeof TASK_FIELDS)[number]
