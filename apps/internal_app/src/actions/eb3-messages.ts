// apps/internal_app/src/actions/eb3-messages.ts
'use server'

import { after } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import { sendWithResend } from '@/lib/jobs/mailer'
import { websiteOrigin } from '@/lib/portal/links'
import type { Result } from '@/lib/jobs/types'
import * as messages from '@/lib/eb3/messages-db'
import { notifyClientOfMessage } from '@/lib/eb3/message-notify'

// Thin Next.js boundary over src/lib/eb3/messages-db.ts. Access is decided by RLS (migration 029).

/** The case conversation; opening it marks the client's messages read (the list shows them as they were). */
export async function getEb3Messages(caseId: string): Promise<messages.Eb3Message[]> {
  if (!isUuid(caseId)) return []
  const db = await createClient()
  const list = await messages.listMessages(db, caseId)
  // The page marks messages read on render, so links to /eb3/[id] must not prefetch.
  if (list.some((m) => m.sender === 'client' && m.staff_read_at === null)) {
    const marked = await messages.markClientMessagesRead(db, caseId)
    if (!marked.ok) console.error('[eb3] marking messages read failed', marked.error)
  }
  return list
}

export async function sendStaffMessage(caseId: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(caseId)) return { ok: false, error: 'Unknown case.' }
  const body = messages.checkBody(formData.get('body'))
  if (!body.ok) return body
  const db = await createClient()
  const saved = await messages.insertStaffMessage(db, caseId, body.value)
  if (!saved.ok) return saved
  // The client was created inside the request, so the email step never reads cookies after the response.
  after(() =>
    notifyClientOfMessage(
      { db, send: sendWithResend, origin: websiteOrigin() },
      { id: saved.value.id, caseId, createdAt: saved.value.created_at },
    ),
  )
  revalidatePath(`/eb3/${caseId}`)
  revalidatePath('/eb3/messages')
  return { ok: true, value: null }
}

export async function getMessageInbox(): Promise<messages.InboxRow[]> {
  return messages.listInbox(await createClient())
}
