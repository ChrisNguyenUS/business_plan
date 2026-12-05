'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { insertTask, removeTask, updateTaskFields } from '@/lib/tasks/tasks-db'
import { isTaskField, parseDueOn, parseTaskLink, parseTaskTitle } from '@/lib/tasks/validation'

// Thin boundary: validate, call, refresh. RLS (024) keeps each person to their
// own tasks; the whole layout is refreshed so the sidebar due count follows.

const UNKNOWN_TASK = { ok: false, error: 'Unknown task.' } as const

function after<T>(result: Result<T>): Result<T> {
  if (result.ok) revalidatePath('/', 'layout')
  return result
}

export async function addTask(input: unknown): Promise<Result<{ id: string }>> {
  const raw = (input ?? {}) as { title?: unknown; due_on?: unknown; link?: unknown }
  const title = parseTaskTitle(raw.title)
  if (!title.ok) return title
  const due = parseDueOn(raw.due_on)
  if (!due.ok) return due
  const link = parseTaskLink(raw.link)
  if (!link.ok) return link
  return after(await insertTask(await createClient(), { title: title.value, due_on: due.value, link: link.value }))
}

export async function updateTask(id: unknown, field: unknown, value: unknown): Promise<Result<{ value: string | null }>> {
  if (!isUuid(id)) return UNKNOWN_TASK
  if (!isTaskField(field)) return { ok: false, error: 'Unknown field.' }
  const parsed = field === 'title' ? parseTaskTitle(value) : parseDueOn(value)
  if (!parsed.ok) return parsed
  const result = await updateTaskFields(await createClient(), id, { [field]: parsed.value })
  if (!result.ok) return result
  revalidatePath('/', 'layout')
  return { ok: true, value: { value: parsed.value } }
}

export async function setTaskDone(id: unknown, done: unknown): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN_TASK
  if (typeof done !== 'boolean') return { ok: false, error: 'Unknown choice.' }
  return after(await updateTaskFields(await createClient(), id, { done_at: done ? new Date().toISOString() : null }))
}

export async function deleteTask(id: unknown): Promise<Result<null>> {
  if (!isUuid(id)) return UNKNOWN_TASK
  return after(await removeTask(await createClient(), id))
}
