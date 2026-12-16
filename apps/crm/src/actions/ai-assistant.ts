'use server'

import { randomUUID } from 'node:crypto'
import { createClient } from '@/lib/supabase/server'
import { findDuplicates, getProspectDetail, getTeam, lastQuestions, listOpenFollowUps, listProspects } from '@/lib/crm/db'
import { completeWithTools, isAiConfigured } from '@/lib/ai/openrouter'
import { aiLimiter, getAiUser } from '@/lib/ai/runtime'
import { askAssistant as runAssistant, type AssistantAnswer, type AssistantMessage } from '@/lib/ai/run'
import { confirmCard, type Created } from '@/lib/ai/confirm'
import { createProspect, saveProspect } from '@/actions/prospects'
import { logInteraction } from '@/actions/interactions'
import type { Result } from '@/lib/crm/types'

// Thin wrapper: the logic lives in lib/ai/. Every read uses the signed-in user's session
// (createClient), never a service-role client.

export async function aiEnabled(): Promise<boolean> {
  return isAiConfigured() && (await getAiUser().catch(() => null)) !== null
}

export async function askAssistant(messages: AssistantMessage[]): Promise<Result<AssistantAnswer>> {
  const client = await createClient()
  return runAssistant(
    {
      session: getAiUser,
      configured: () => isAiConfigured(),
      allow: (id) => aiLimiter.allow(id),
      listProspects: async () => (await listProspects(client)).rows,
      getDetail: (id) => getProspectDetail(client, id),
      team: () => getTeam(client),
      lastQuestions: () => lastQuestions(client),
      openFollowUps: () => listOpenFollowUps(client),
      duplicates: (phone, url, email) => findDuplicates(client, phone, url, null, email ?? null),
      complete: (opts) => completeWithTools(opts),
      model: () => process.env.OPENROUTER_MODEL ?? '',
      log: (line) => console.info(line),
      now: () => new Date(),
      newId: () => randomUUID(),
    },
    messages
  )
}

/** Create / Confirm on a card. The card the browser sends is re-checked from scratch. */
export async function confirmAssistantCard(card: unknown): Promise<Result<Created>> {
  const client = await createClient()
  return confirmCard(
    {
      session: getAiUser,
      getProspect: async (id) => (await getProspectDetail(client, id))?.prospect ?? null,
      duplicates: (phone, url, email) => findDuplicates(client, phone, url, null, email),
      createProspect,
      saveProspect,
      logInteraction,
      log: (line) => console.info(line),
      now: () => new Date(),
    },
    card
  )
}
