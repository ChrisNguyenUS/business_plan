'use server'

import { refreshProspect } from './refresh'
import { createClient } from '@/lib/supabase/server'
import { MAX_SEND, sendErrorMessage } from '@/lib/crm/send'
import { isUuid } from '@/lib/crm/validate'
import type { Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

/**
 * Send a text message to the customer through the crm-chatbotx-send Edge Function, as the signed-in
 * user (their access token; the function takes sent_by from that token, never from us).
 * Logs only the status code.
 */
export async function sendChatMessage(prospectId: string, conversationId: string, text: string, idempotencyKey: string): Promise<Result<{ recorded: boolean }>> {
  const body = typeof text === 'string' ? text.trim() : ''
  if (!isUuid(prospectId) || !isUuid(idempotencyKey) || typeof conversationId !== 'string' || !/^\d{1,30}$/.test(conversationId.trim())) return { ok: false, error: vi.errors.notFound }
  if (body === '' || body.length > MAX_SEND) return { ok: false, error: vi.errors.invalid }

  const supabase = await createClient()
  const { data } = await supabase.auth.getSession()
  const accessToken = data.session?.access_token
  if (!accessToken) return { ok: false, error: vi.errors.forbidden }

  let res: Response
  try {
    res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/crm-chatbotx-send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ prospect_id: prospectId, conversation_id: conversationId.trim(), text: body, idempotency_key: idempotencyKey }),
      signal: AbortSignal.timeout(45_000),
      cache: 'no-store',
    })
  } catch {
    console.error('send chat failed: network')
    return { ok: false, error: vi.chat.send.unavailable }
  }

  const json = (await res.json().catch(() => null)) as { error?: string; recorded?: boolean } | null
  if (!res.ok) {
    console.error('send chat failed', res.status, json?.error ?? '-')
    return { ok: false, error: sendErrorMessage(res.status, json?.error ?? null) }
  }
  refreshProspect(prospectId)
  return { ok: true, value: { recorded: json?.recorded !== false } }
}
