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

// Thin Next.js boundary over src/lib/eb3/messages-db.ts. Access is decided by RLS (migrations 029 and 032).

type ThreadKind = messages.ThreadKind

/** The conversation; opening it marks the client's messages read (the list shows them as they were). */
async function readThread(kind: ThreadKind, id: string): Promise<messages.Eb3Message[]> {
  if (!isUuid(id)) return []
  const db = await createClient()
  const list = await messages.listMessages(db, id, kind)
  // The page marks messages read on render, so links to /eb3/[id] and /jobs/[id] must not prefetch.
  if (list.some((m) => m.sender === 'client' && m.staff_read_at === null)) {
    const marked = await messages.markClientMessagesRead(db, id, kind)
    if (!marked.ok) console.error('[eb3] marking messages read failed', marked.error)
  }
  return list
}

async function sendToThread(kind: ThreadKind, id: string, formData: FormData): Promise<Result<null>> {
  if (!isUuid(id)) return { ok: false, error: kind === 'job' ? 'Unknown service.' : 'Unknown case.' }
  const body = messages.checkBody(formData.get('body'))
  if (!body.ok) return body
  const db = await createClient()
  const saved = await messages.insertStaffMessage(db, id, body.value, kind)
  if (!saved.ok) return saved
  // The client was created inside the request, so the email step never reads cookies after the response.
  after(() =>
    notifyClientOfMessage(
      { db, send: sendWithResend, origin: websiteOrigin() },
      { id: saved.value.id, kind, threadId: id, createdAt: saved.value.created_at },
    ),
  )
  revalidatePath(kind === 'job' ? `/jobs/${id}` : `/eb3/${id}`)
  revalidatePath('/eb3/messages')
  return { ok: true, value: null }
}

export async function getEb3Messages(caseId: string): Promise<messages.Eb3Message[]> {
  return readThread('eb3', caseId)
}

export async function getJobMessages(jobId: string): Promise<messages.Eb3Message[]> {
  return readThread('job', jobId)
}

export async function sendStaffMessage(caseId: string, formData: FormData): Promise<Result<null>> {
  return sendToThread('eb3', caseId, formData)
}

export async function sendJobStaffMessage(jobId: string, formData: FormData): Promise<Result<null>> {
  return sendToThread('job', jobId, formData)
}

export async function getMessageInbox(): Promise<messages.InboxRow[]> {
  return messages.listInbox(await createClient())
}
