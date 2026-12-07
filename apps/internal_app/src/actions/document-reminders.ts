'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import { sendWithResend } from '@/lib/jobs/mailer'
import { websiteOrigin } from '@/lib/portal/links'
import type { Result } from '@/lib/jobs/types'
import type { ReminderKind } from '@/lib/documents/reminder'
import {
  UNKNOWN_TARGET,
  buildReminderDraft,
  loadReminderPanel,
  sendDocumentReminder,
  type ReminderDraft,
  type ReminderPanel,
} from '@/lib/documents/reminder-db'

// Thin Next.js boundary over src/lib/documents/reminder-db.ts. Access is decided by RLS:
// EB-3 for staff, jobs for admins (migration 034).

const UNKNOWN: { ok: false; error: string } = { ok: false, error: UNKNOWN_TARGET }
const isKind = (kind: string): kind is ReminderKind => kind === 'eb3' || kind === 'job'
const pagePath = (kind: ReminderKind, id: string) => (kind === 'eb3' ? `/eb3/${id}` : `/jobs/${id}`)

export async function getReminderDraft(kind: string, id: string, language: string): Promise<Result<ReminderDraft>> {
  if (!isKind(kind) || !isUuid(id)) return UNKNOWN
  if (language !== 'vi' && language !== 'en') return { ok: false, error: 'Choose Vietnamese or English.' }
  try {
    return await buildReminderDraft(await createClient(), kind, id, language)
  } catch (error) {
    console.error('[documents] reminder draft failed', error)
    return { ok: false, error: 'Could not prepare the email. Try again.' }
  }
}

export async function sendReminder(
  kind: string,
  id: string,
  input: { language: string; subject: string; body: string }
): Promise<Result<{ to: string }>> {
  if (!isKind(kind) || !isUuid(id)) return UNKNOWN
  try {
    const result = await sendDocumentReminder(await createClient(), sendWithResend, kind, id, input, websiteOrigin())
    // Refresh after a failed send too: the attempt was logged.
    revalidatePath(pagePath(kind, id))
    return result
  } catch (error) {
    console.error('[documents] reminder send failed', error)
    return { ok: false, error: 'Could not send the email. Try again.' }
  }
}

export async function getReminderPanel(kind: string, id: string): Promise<ReminderPanel | null> {
  if (!isKind(kind) || !isUuid(id)) return null
  try {
    return await loadReminderPanel(await createClient(), kind, id)
  } catch (error) {
    console.error('[documents] reminder panel failed', error)
    return null
  }
}
