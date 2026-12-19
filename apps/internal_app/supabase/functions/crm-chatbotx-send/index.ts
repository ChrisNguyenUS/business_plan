// Edge Function crm-chatbotx-send: a CRM user sends a text message to a customer through ChatbotX.
// verify_jwt = true (config.toml). The caller is re-checked with is_crm_user(); sent_by is always the
// JWT user. Logs only status codes, never message text, ids or the token.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { buildIngest, parseInput, postMessage } from './send.ts'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 })

  const url = Deno.env.get('SUPABASE_URL')
  const anon = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const token = Deno.env.get('CHATBOTX_API_TOKEN')
  const workspaceId = Deno.env.get('CHATBOTX_WORKSPACE_ID')
  if (!url || !anon || !serviceKey || !token || !workspaceId) return json(500, { error: 'not_configured' })

  const auth = req.headers.get('Authorization')
  if (!auth) return json(401, { error: 'unauthorized' })

  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return json(400, { error: 'invalid' })
  }
  const input = parseInput(raw)
  if (!input) return json(400, { error: 'invalid' })

  // The user's own client: RLS applies to every read below.
  const user = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data: who, error: whoErr } = await user.auth.getUser()
  if (whoErr || !who?.user) return json(401, { error: 'unauthorized' })
  const userId = who.user.id

  const { data: isCrm, error: crmErr } = await user.rpc('is_crm_user')
  if (crmErr || isCrm !== true) return json(403, { error: 'forbidden' })

  // A converted prospect lives in the internal app now: no sending from the CRM.
  const { data: pros, error: prosErr } = await user.from('crm_prospects').select('converted_client_id').eq('id', input.prospectId).maybeSingle()
  if (prosErr) return json(500, { error: 'lookup_failed' })
  if (!pros) return json(404, { error: 'not_found' })
  if (pros.converted_client_id !== null) return json(409, { error: 'converted' })

  // The conversation must belong to this prospect (through one of its chatbotx links).
  const { data: links, error: linkErr } = await user
    .from('crm_channel_links')
    .select('id, external_id')
    .eq('prospect_id', input.prospectId)
    .eq('provider', 'chatbotx')
  if (linkErr) return json(500, { error: 'lookup_failed' })
  if (!links || links.length === 0) return json(404, { error: 'not_found' })

  const { data: msgs, error: msgErr } = await user
    .from('crm_messages')
    .select('channel, channel_link_id')
    .eq('external_conversation_id', input.conversationId)
    .in('channel_link_id', links.map((l) => l.id))
    .limit(1)
  if (msgErr) return json(500, { error: 'lookup_failed' })
  const found = msgs?.[0]
  const link = found ? links.find((l) => l.id === found.channel_link_id) : undefined
  if (!found || !link) return json(404, { error: 'not_found' })

  const sent = await postMessage({ token, workspaceId }, input.conversationId, input.text, input.key)
  if (!sent.ok) {
    console.error('chatbotx send failed', sent.upstream.status, sent.upstream.code ?? '-')
    return json(sent.failure.status, { error: sent.failure.error })
  }

  // Accepted but no readable id: it was sent, the next sync stores it.
  if (!sent.message) return json(200, { ok: true, recorded: false })

  const db = createClient(url, serviceKey, { auth: { persistSession: false } })
  const { error: ingestErr } = await db.rpc('crm_ingest_chat', {
    p: buildIngest({
      contactExternalId: link.external_id,
      conversationId: input.conversationId,
      channel: found.channel,
      userId,
      text: input.text,
      message: sent.message,
    }),
  })
  if (ingestErr) {
    // The customer already has the message; the next sync stores it (without the sender).
    console.error('ingest after send failed', ingestErr.code ?? 'error')
    return json(200, { ok: true, recorded: false })
  }
  return json(200, { ok: true, recorded: true })
})
