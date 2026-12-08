'use server'

import { getStaffSession } from '@/lib/auth/session'
import { completeJson, isAiConfigured } from '@/lib/ai/openrouter'
import { memoryDailyLimiter } from '@/lib/ai/limit'
import { proposeFromNote } from '@/lib/ai/propose'
import type { Result } from '@/lib/jobs/types'
import type { ValidatedProposals } from '@/lib/ai/validate'

// Thin wrapper: the logic lives in lib/ai/propose.ts. Nothing is saved here;
// the form's normal Save does that.

const limiter = memoryDailyLimiter()

export async function proposeClientFieldsFromNote(
  note: string,
  current: Record<string, string>
): Promise<Result<ValidatedProposals>> {
  return proposeFromNote(
    {
      session: async () => {
        const s = await getStaffSession()
        // Portal clients share this Supabase project; only staff/admin may use AI.
        return s && (s.role === 'staff' || s.role === 'admin') ? { id: s.id } : null
      },
      configured: () => isAiConfigured(),
      allow: (id) => limiter.allow(id),
      complete: (opts) => completeJson(opts),
      model: () => process.env.OPENROUTER_MODEL ?? '',
      log: (line) => console.info(line),
      now: () => Date.now(),
    },
    note,
    current
  )
}
