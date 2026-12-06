import type { SupabaseClient } from '@supabase/supabase-js';

/** Sends a correction request; the new request id, or null on any failure. */
export async function requestFamilyChange(
  client: Pick<SupabaseClient, 'rpc'>,
  args: { caseId: string; dependentId: string | null; message: string },
): Promise<string | null> {
  const { data, error } = await client.rpc('portal_request_family_change', {
    p_eb3_case_id: args.caseId,
    p_dependent_id: args.dependentId,
    p_message: args.message.trim(),
  });
  if (error || typeof data !== 'string') {
    if (error) console.error('portal_request_family_change failed', error);
    return null;
  }
  return data;
}
