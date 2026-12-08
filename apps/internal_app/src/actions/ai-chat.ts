'use server'

import { completeJson, isAiConfigured } from '@/lib/ai/openrouter'
import { aiLimiter, getAiStaff } from '@/lib/ai/runtime'
import { askRecord, type ChatMessage } from '@/lib/ai/chat-run'
import { applyProposal } from '@/lib/ai/chat-apply'
import { saveClientField, saveEb3Field, saveReceiptNumber } from '@/actions/inline'
import { addNote } from '@/actions/notes'
import { addTask } from '@/actions/tasks'
import { loadPeek } from '@/lib/peek/load'
import type { Result } from '@/lib/jobs/types'
import type { ChatAnswer } from '@/lib/ai/chat'

// Thin wrapper: the logic lives in lib/ai/chat-run.ts. Reads use the signed-in
// user's session only (never the service-role client).

export async function askRecordAI(peek: string, messages: ChatMessage[]): Promise<Result<ChatAnswer>> {
  return askRecord(
    {
      session: getAiStaff,
      configured: () => isAiConfigured(),
      allow: (id) => aiLimiter.allow(id),
      load: (p, isAdmin) => loadPeek(p, isAdmin),
      complete: (opts) => completeJson(opts),
      model: () => process.env.OPENROUTER_MODEL ?? '',
      log: (line) => console.info(line),
      now: () => Date.now(),
    },
    peek,
    messages
  )
}

export async function applyRecordAIProposal(peek: string, proposal: unknown): Promise<Result<null>> {
  return applyProposal(
    {
      session: getAiStaff,
      load: (p, isAdmin) => loadPeek(p, isAdmin),
      log: (line) => console.info(line),
      actions: { saveClientField, saveEb3Field, saveReceiptNumber, addNote, addTask },
    },
    peek,
    proposal
  )
}
