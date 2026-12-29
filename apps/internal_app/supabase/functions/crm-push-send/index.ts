// Edge Function crm-push-send: sends the queued CRM notifications (migration 058).
// Called by crm_push_tick() through pg_net. Auth is the vault secret in header x-push-secret
// (deploy with verify_jwt = false, see config.toml). Logs only counts and codes, never a name,
// an endpoint or a key.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { deliver, type Claimed } from './send.ts'
import { sendPush } from './webpush.ts'

const SUBJECT = 'https://crm.mannaos.com'
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 })

  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) return json(500, { error: 'not_configured' })
  const db = createClient(url, key, { auth: { persistSession: false } })

  const { data: ok, error: authErr } = await db.rpc('crm_push_authorized', { p_secret: req.headers.get('x-push-secret') ?? '' })
  if (authErr || ok !== true) return new Response(null, { status: 401 })

  // Before claiming, so a missing key does not use up attempts.
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  if (!publicKey || !privateKey) {
    console.error('push not configured')
    return json(500, { error: 'not_configured' })
  }
  const vapid = { publicKey, privateKey, subject: SUBJECT }

  const { data: rows, error: claimErr } = await db.rpc('crm_push_claim')
  if (claimErr) {
    console.error('claim failed', claimErr.code ?? 'error')
    return json(500, { error: 'claim_failed' })
  }

  const count = await deliver((rows ?? []) as Claimed[], {
    push: (device, payload, ttl) => sendPush(device, payload, ttl, vapid),
    // A failed write leaves the row 'sending'; crm_push_claim takes it again after 5 minutes.
    finish: async (ids, result, error) => {
      const { error: e } = await db.rpc('crm_push_finish', { p_ids: ids, p_result: result, p_error: error })
      if (e) console.error('finish failed', e.code ?? 'error')
    },
    forget: async (endpoint) => {
      const { error: e } = await db.rpc('crm_push_forget', { p_endpoint: endpoint })
      if (e) console.error('forget failed', e.code ?? 'error')
    },
  })
  if (count.retry || count.failed) console.error('push problems', JSON.stringify(count))
  return json(200, count)
})
