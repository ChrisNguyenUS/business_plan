'use server'

import { createClient } from '@/lib/supabase/server'
import { dbErrorMessage } from '@/lib/crm/errors'
import type { Result } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

export type PushDevice = { endpoint: string; p256dh: string; auth: string }

const text = (x: unknown, max: number): x is string => typeof x === 'string' && x.length > 0 && x.length <= max

async function call(fn: string, args?: Record<string, string>): Promise<Result<null>> {
  const { error } = await (await createClient()).rpc(fn, args)
  if (!error) return { ok: true, value: null }
  console.error('push rpc failed', fn, error.code ?? 'error') // never the endpoint
  return { ok: false, error: dbErrorMessage(error) }
}

/** The database checks the caller and accepts only known push services (058). */
export async function savePushDevice(d: PushDevice): Promise<Result<null>> {
  if (!text(d?.endpoint, 1000) || !text(d.p256dh, 200) || !text(d.auth, 100)) return { ok: false, error: vi.errors.invalid }
  return call('crm_push_save', { p_endpoint: d.endpoint, p_p256dh: d.p256dh, p_auth: d.auth })
}

export async function removePushDevice(endpoint: string): Promise<Result<null>> {
  if (!text(endpoint, 1000)) return { ok: false, error: vi.errors.invalid }
  return call('crm_push_remove', { p_endpoint: endpoint })
}

export async function sendTestPush(): Promise<Result<null>> {
  return call('crm_push_test')
}
