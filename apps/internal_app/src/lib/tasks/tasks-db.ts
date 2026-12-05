import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import { LINK_COLUMN, type TaskLink, type TaskRecord, type TaskRow } from './types'

// Supabase access for tasks. RLS (024) limits every call to the caller's own
// tasks; a refused write comes back as zero rows and is reported as such.

export type Db = Pick<SupabaseClient, 'from'>

export const NOT_EDITABLE = 'Task not found or not editable.'

const TASK_SELECT =
  'id, title, due_on, done_at, case_id, client_id, eb3_case_id, ' +
  'case:cases!tasks_case_id_fkey(id, primary_client:clients!cases_primary_client_id_fkey(first_name, last_name)), ' +
  'client:clients!tasks_client_id_fkey(id, first_name, last_name), ' +
  'eb3:eb3_cases!tasks_eb3_case_id_fkey(id, client:clients!eb3_cases_client_id_fkey(first_name, last_name))'

type Name = { first_name: string | null; last_name: string | null } | null
type RawTask = {
  id: string
  title: string
  due_on: string | null
  done_at: string | null
  case_id: string | null
  client_id: string | null
  eb3_case_id: string | null
  case: { id: string; primary_client: Name } | null
  client: ({ id: string } & NonNullable<Name>) | null
  eb3: { id: string; client: Name } | null
}

const nameOf = (n: Name) => (n ? [n.last_name, n.first_name].filter(Boolean).join(', ') : '')

function recordOf(raw: RawTask): TaskRecord | null {
  if (raw.case_id) return { kind: 'case', id: raw.case_id, label: nameOf(raw.case?.primary_client ?? null) || 'Case' }
  if (raw.client_id) return { kind: 'client', id: raw.client_id, label: nameOf(raw.client) || 'Client' }
  if (raw.eb3_case_id) {
    const name = nameOf(raw.eb3?.client ?? null)
    return { kind: 'eb3', id: raw.eb3_case_id, label: name ? `${name} (EB-3)` : 'EB-3 case' }
  }
  return null
}

function toRow(raw: RawTask): TaskRow {
  return { id: raw.id, title: raw.title, due_on: raw.due_on, done_at: raw.done_at, record: recordOf(raw) }
}

function linkOf(raw: { case_id: string | null; client_id: string | null; eb3_case_id: string | null }): TaskLink | null {
  if (raw.case_id) return { kind: 'case', id: raw.case_id }
  if (raw.client_id) return { kind: 'client', id: raw.client_id }
  if (raw.eb3_case_id) return { kind: 'eb3', id: raw.eb3_case_id }
  return null
}

export async function listMyOpenTasks(db: Db): Promise<TaskRow[]> {
  const { data, error } = await db
    .from('tasks')
    .select(TASK_SELECT)
    .is('done_at', null)
    .order('due_on', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })
    .limit(500)
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as RawTask[]).map(toRow)
}

export async function listTasksFor(db: Db, link: TaskLink): Promise<TaskRow[]> {
  const { data, error } = await db
    .from('tasks')
    .select(TASK_SELECT)
    .eq(LINK_COLUMN[link.kind], link.id)
    .order('due_on', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true })
    .limit(200)
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as RawTask[]).map(toRow)
}

/** Open tasks due today or earlier: the red count on the Dashboard nav item. */
export async function countDueTasks(db: Db, today: string): Promise<number> {
  const { count, error } = await db
    .from('tasks')
    .select('id', { count: 'exact', head: true })
    .is('done_at', null)
    .lte('due_on', today)
  if (error) throw new Error(error.message)
  return count ?? 0
}

export async function insertTask(
  db: Db,
  input: { title: string; due_on: string | null; link: TaskLink | null }
): Promise<Result<{ id: string }>> {
  const row: Record<string, string | null> = { title: input.title, due_on: input.due_on }
  if (input.link) row[LINK_COLUMN[input.link.kind]] = input.link.id
  const { data, error } = await db.from('tasks').insert(row).select('id').single()
  if (error || !data) return { ok: false, error: 'Could not add the task.' }
  return { ok: true, value: { id: (data as { id: string }).id } }
}

export async function updateTaskFields(
  db: Db,
  id: string,
  patch: { title?: string; due_on?: string | null; done_at?: string | null }
): Promise<Result<null>> {
  const { data, error } = await db.from('tasks').update(patch).eq('id', id).select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: NOT_EDITABLE }
  return { ok: true, value: null }
}

export async function removeTask(db: Db, id: string): Promise<Result<null>> {
  const { data, error } = await db.from('tasks').delete().eq('id', id).select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: NOT_EDITABLE }
  return { ok: true, value: null }
}

/** For bell rows: which record each (still existing, own) task points at. */
export async function taskIdsLinks(db: Db, ids: string[]): Promise<Map<string, TaskLink | null>> {
  const links = new Map<string, TaskLink | null>()
  if (ids.length === 0) return links
  const { data, error } = await db.from('tasks').select('id, case_id, client_id, eb3_case_id').in('id', ids)
  if (error) throw new Error(error.message)
  for (const raw of (data ?? []) as { id: string; case_id: string | null; client_id: string | null; eb3_case_id: string | null }[]) {
    links.set(raw.id, linkOf(raw))
  }
  return links
}
