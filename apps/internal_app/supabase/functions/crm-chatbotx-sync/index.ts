// Edge Function crm-chatbotx-sync: pulls ChatbotX conversations into the CRM via crm_ingest_chat.
// Auth is the vault secret in header x-sync-secret (deploy with verify_jwt = false, see config.toml).
// Logs only counts and error codes, never message text, names, phones, emails or the token.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { createClient as createChatbotx, TransientError } from './chatbotx.ts'
import { InvalidInputError, nextState, runSync } from './sync.ts'
import type { SyncState } from './map.ts'

const BUDGET_MS = 110_000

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

  const { data: state, error: stateErr } = await db
    .from('crm_chat_sync_state')
    .select('last_synced_at, backfill_before, backfill_done')
    .eq('id', 1)
    .single()
  if (stateErr || !state) return json(500, { error: 'state_unreadable' })

  const result = await runSync({
    client: createChatbotx({ token, workspaceId }),
    state: state as SyncState,
    now: runStart,
    budgetMs: BUDGET_MS,
    ingest: async (p) => {
      const { data, error } = await db.rpc('crm_ingest_chat', { p })
      if (error) {
        if (error.code === '23514') throw new InvalidInputError('crm_ingest_invalid')
        throw new TransientError(`ingest ${error.code ?? 'error'}`)
      }
      return data as { inserted: number; created_prospect: boolean }
    },
  }).catch((e: unknown) => {
    // Unexpected failure: leave the state untouched so the same window is retried.
    console.error('sync failed', e instanceof Error ? e.name : 'unknown')
    return null
  })
  if (!result) return json(500, { error: 'sync_failed' })

  const { error: writeErr } = await db.from('crm_chat_sync_state').update(nextState(state as SyncState, result, new Date())).eq('id', 1)
  if (writeErr) console.error('state write failed', writeErr.code)

  return json(200, {
    conversations: result.conversations,
    inserted: result.inserted,
    created_prospects: result.created_prospects,
    skipped: result.skipped,
    backfill_done: result.backfillDone,
    partial: result.partial,
  })
})
