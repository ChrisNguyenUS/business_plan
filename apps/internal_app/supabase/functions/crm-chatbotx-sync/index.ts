// Edge Function crm-chatbotx-sync: pulls ChatbotX conversations into the CRM via crm_ingest_chat.
// Auth is the vault secret in header x-sync-secret (deploy with verify_jwt = false, see config.toml).
// Logs only counts and error codes, never message text, names, phones, emails or the token.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { createClient as createChatbotx, TransientError } from './chatbotx.ts'
import { InvalidInputError, nextState, runSync, type CheckableSend } from './sync.ts'
import type { SyncState } from './map.ts'

const BUDGET_MS = 110_000
// ~5 min between runs: every linked contact is re-read about every (links / this) runs.
const CONTACT_REFRESH_PER_RUN = 40

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 })
  const runStart = new Date()

  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) return json(500, { error: 'not_configured' })
  const db = createClient(url, key, { auth: { persistSession: false } })

  const { data: ok, error: authErr } = await db.rpc('crm_chat_sync_authorized', {
    p_secret: req.headers.get('x-sync-secret') ?? '',
  })
  if (authErr || ok !== true) return new Response(null, { status: 401 })

  const token = Deno.env.get('CHATBOTX_API_TOKEN')
  const workspaceId = Deno.env.get('CHATBOTX_WORKSPACE_ID')
  if (!token || !workspaceId) return json(500, { error: 'not_configured' })

  const { data: got, error: leaseErr } = await db.rpc('crm_chat_sync_acquire', { p_seconds: 170 })
  if (leaseErr) return json(500, { error: 'lease_failed' })
  if (got !== true) return json(200, { skipped: 'busy' })

  try {
    const { data: state, error: stateErr } = await db
      .from('crm_chat_sync_state')
      .select('last_synced_at, backfill_before, backfill_done')
      .eq('id', 1)
      .single()
    if (stateErr || !state) return json(500, { error: 'state_unreadable' })

    const floor = new Date(Deno.env.get('CHATBOTX_HISTORY_START') ?? '2025-01-01')
    let result
    try {
      result = await runSync({
        client: createChatbotx({ token, workspaceId }),
        state: state as SyncState,
        now: runStart,
        budgetMs: BUDGET_MS,
        sends: {
          due: async () => {
            const now = Date.now()
            const { data, error } = await db
              .from('crm_messages')
              .select('external_message_id, external_conversation_id, sent_at')
              .eq('provider', 'chatbotx')
              .eq('direction', 'out')
              .not('sent_by', 'is', null)
              .is('delivery_failed_at', null)
              .gte('sent_at', new Date(now - 60 * 60_000).toISOString())
              .lte('sent_at', new Date(now - 2 * 60_000).toISOString())
              .order('sent_at', { ascending: true })
              .limit(50)
            if (error) throw new TransientError(`sends ${error.code ?? 'error'}`)
            return (data ?? []) as CheckableSend[]
          },
          mark: async (id) => {
            const { data, error } = await db.rpc('crm_mark_send_failed', { p_external_message_id: id })
            if (error) throw new TransientError(`mark ${error.code ?? 'error'}`)
            return data === true
          },
        },
        contacts: {
          due: async () => {
            const { data, error } = await db
              .from('crm_channel_links')
              .select('external_id')
              .eq('provider', 'chatbotx')
              .order('name_checked_at', { ascending: true, nullsFirst: true })
              .limit(CONTACT_REFRESH_PER_RUN)
            if (error) throw new TransientError(`links ${error.code ?? 'error'}`)
            return (data ?? []).map((x) => String(x.external_id))
          },
          apply: async (c) => {
            const { data, error } = await db.rpc('crm_refresh_chat_contact', { p: c })
            if (error) throw new TransientError(`refresh ${error.code ?? 'error'}`)
            return (data as { changed?: boolean } | null)?.changed === true
          },
        },
        historyFloor: Number.isNaN(floor.getTime()) ? new Date('2025-01-01') : floor,
        ingest: async (p) => {
          const { data, error } = await db.rpc('crm_ingest_chat', { p })
          if (error) {
            // 23514 = crm_ingest_invalid, 22xxx = bad data (NUL byte, bad text/uuid): skip that conversation.
            if (error.code === '23514' || error.code?.startsWith('22')) throw new InvalidInputError('crm_ingest_invalid')
            throw new TransientError(`ingest ${error.code ?? 'error'}`)
          }
          return data as { inserted: number; created_prospect: boolean }
        },
      })
    } catch (e) {
      // Leave the sync position alone, but record the failure (short code only, no details).
      const code = e instanceof Error && /^chatbotx \d+$/.test(e.message) ? e.message : `error ${e instanceof Error ? e.name : 'unknown'}`
      console.error('sync failed', code)
      const end = new Date().toISOString()
      await db.from('crm_chat_sync_state').update({ last_run_at: end, last_error: code, updated_at: end }).eq('id', 1)
      return json(500, { error: 'sync_failed' })
    }

    const { error: writeErr } = await db
      .from('crm_chat_sync_state')
      .update(nextState(state as SyncState, result, runStart, new Date()))
      .eq('id', 1)
    if (writeErr) {
      console.error('state write failed', writeErr.code)
      return json(500, { error: 'state_write_failed' })
    }

    return json(200, {
      conversations: result.conversations,
      inserted: result.inserted,
      created_prospects: result.created_prospects,
      skipped: result.skipped,
      backfill_done: result.backfillDone,
      partial: result.partial,
      send_failed: result.sendFailed,
      names_updated: result.namesUpdated,
    })
  } finally {
    await db.rpc('crm_chat_sync_release')
  }
})
