'use server'

import { randomUUID } from 'node:crypto'
import { completeWithTools, isAiConfigured } from '@/lib/ai/openrouter'
import { aiLimiter, getAiStaff } from '@/lib/ai/runtime'
import { askAssistant as runAssistant, type AssistantAnswer, type AssistantMessage } from '@/lib/ai/assistant/run'
import { searchRecords } from '@/actions/search'
import { loadPeek } from '@/lib/peek/load'
import { todayInTexas } from '@/lib/tasks/dates'
import type { Result } from '@/lib/jobs/types'

// Thin wrapper: the logic lives in lib/ai/assistant/. Reads use the signed-in
// user's session only (never the service-role client).

export async function askAssistant(messages: AssistantMessage[]): Promise<Result<AssistantAnswer>> {
  return runAssistant(
    {
      session: getAiStaff,
      configured: () => isAiConfigured(),
      allow: (id) => aiLimiter.allow(id),
      search: (query) => searchRecords(query),
      load: (peek, isAdmin) => loadPeek(peek, isAdmin),
      complete: (opts) => completeWithTools(opts),
      model: () => process.env.OPENROUTER_MODEL ?? '',
      log: (line) => console.info(line),
      now: () => Date.now(),
      newId: () => randomUUID(),
      today: () => todayInTexas(new Date()),
    },
    messages
  )
}
