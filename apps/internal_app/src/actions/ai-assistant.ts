'use server'

import { randomUUID } from 'node:crypto'
import { completeWithTools, isAiConfigured } from '@/lib/ai/openrouter'
import { aiLimiter, getAiStaff } from '@/lib/ai/runtime'
import { askAssistant as runAssistant, type AssistantAnswer, type AssistantMessage } from '@/lib/ai/assistant/run'
import { confirmCard, type Created } from '@/lib/ai/assistant/confirm'
import { searchRecords } from '@/actions/search'
import { createClient_ } from '@/actions/clients'
import { createCase } from '@/actions/cases'
import { createEb3Case } from '@/actions/eb3'
import { saveClientField, saveEb3Field } from '@/actions/inline'
import { addTask } from '@/actions/tasks'
import { addNote } from '@/actions/notes'
import { loadPeek } from '@/lib/peek/load'
import { todayInTexas } from '@/lib/tasks/dates'
import type { Result } from '@/lib/jobs/types'
import { getLang } from '@/i18n/server'

// Thin wrapper: the logic lives in lib/ai/assistant/. Reads use the signed-in
// user's session only (never the service-role client).

export async function askAssistant(messages: AssistantMessage[]): Promise<Result<AssistantAnswer>> {
  // The language comes from the cookie on the server, not from anything the browser sends.
  const lang = await getLang()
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
      staffLang: () => lang,
    },
    messages
  )
}

/** Create / Confirm on a card. The card the browser sends is re-checked from scratch. */
export async function confirmAssistantCard(card: unknown): Promise<Result<Created>> {
  return confirmCard(
    {
      session: getAiStaff,
      load: (peek, isAdmin) => loadPeek(peek, isAdmin),
      log: (line) => console.info(line),
      actions: {
        createClient: createClient_,
        createCase,
        createEb3Case,
        saveClientField,
        saveEb3Field,
        addTask: (input) => addTask(input),
        addNote,
      },
    },
    card
  )
}
