'use server'

import { refreshProspect as refresh } from './refresh'
import { createClient } from '@/lib/supabase/server'
import { completeFollowUpRpc, scheduleFollowUpRpc, updateInteraction, updateNotes } from '@/lib/crm/db'
import { parseInteractionInput, isUuid } from '@/lib/crm/validate'
import type { Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const UNKNOWN = { ok: false, error: vi.errors.notFound } as const
const YEAR_MS = 366 * 86_400_000

/** New or moved follow-up (replaces the open one); dueAt null = "Không hẹn" (cancels it). */
export async function scheduleFollowUp(prospectId: string, dueAt: string | null, nextAction: string): Promise<Result<null>> {
  if (!isUuid(prospectId)) return UNKNOWN
  if (dueAt !== null && typeof dueAt !== 'string') return { ok: false, error: vi.errors.invalid }
  if (dueAt !== null) {
    const t = new Date(dueAt).getTime()
    if (Number.isNaN(t) || t < Date.now() - 60_000 || t > Date.now() + YEAR_MS) return { ok: false, error: vi.errors.followUpDate }
  }
  const action = typeof nextAction === 'string' ? nextAction.trim() : ''
  if (action.length > 200) return { ok: false, error: vi.errors.tooLong(200) }
  const r = await scheduleFollowUpRpc(await createClient(), prospectId, dueAt, action === '' ? null : action)
  if (!r.ok) return r
  refresh(prospectId)
  return { ok: true, value: null }
}

/** Done. Never changes the stage. */
export async function completeFollowUp(prospectId: string, followUpId: string): Promise<Result<null>> {
  if (!isUuid(prospectId) || !isUuid(followUpId)) return UNKNOWN
  const r = await completeFollowUpRpc(await createClient(), followUpId)
  if (r.ok) refresh(prospectId)
  return r
}

export async function saveNotes(prospectId: string, notes: string): Promise<Result<null>> {
  if (!isUuid(prospectId)) return UNKNOWN
  if (typeof notes !== 'string') return { ok: false, error: vi.errors.invalid }
  const text = notes.trim()
  if (text.length > 10000) return { ok: false, error: vi.errors.tooLong(10000) }
  const r = await updateNotes(await createClient(), prospectId, text === '' ? null : text)
  if (r.ok) refresh(prospectId)
  return r
}

/** Author or admin (RLS) edits a logged conversation; the old version is kept by the database. */
export async function editInteraction(prospectId: string, interactionId: string, form: FormData): Promise<Result<null>> {
  if (!isUuid(prospectId) || !isUuid(interactionId)) return UNKNOWN
  const raw = { ...Object.fromEntries(form), topics: form.getAll('topics') }
  delete (raw as Record<string, unknown>).follow_up_at
  delete (raw as Record<string, unknown>).next_follow_up_on
  const parsed = parseInteractionInput(raw, new Date(), { requireCallbackTime: false }) // editing never sets a follow-up
  if (!parsed.ok) return parsed
  const v = parsed.value
  const r = await updateInteraction(await createClient(), interactionId, {
    outcome: v.outcome, occurred_at: v.occurred_at, duration_minutes: v.duration_minutes, channel: v.channel,
    topics: v.topics, customer_questions: v.customer_questions, notes_to_remember: v.notes_to_remember, summary: v.summary ?? null,
  })
  if (r.ok) refresh(prospectId)
  return r
}
