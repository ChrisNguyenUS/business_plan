'use server'

import { completeJson, isAiConfigured } from '@/lib/ai/openrouter'
import { aiLimiter, getAiStaff } from '@/lib/ai/runtime'
import { proposeFromNote } from '@/lib/ai/propose'
import type { Result } from '@/lib/jobs/types'
import type { ValidatedProposals } from '@/lib/ai/validate'

// Thin wrapper: the logic lives in lib/ai/propose.ts. Nothing is saved here;
// the form's normal Save does that.

export async function proposeClientFieldsFromNote(
  note: string,
  current: Record<string, string>
): Promise<Result<ValidatedProposals>> {
  return proposeFromNote(
    {
      session: async () => {
        const s = await getAiStaff()
        return s ? { id: s.id } : null
      },
      configured: () => isAiConfigured(),
      allow: (id) => aiLimiter.allow(id),
      complete: (opts) => completeJson(opts),
      model: () => process.env.OPENROUTER_MODEL ?? '',
      log: (line) => console.info(line),
      now: () => Date.now(),
    },
    note,
    current
  )
}
