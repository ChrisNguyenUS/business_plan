import type { SupabaseClient } from '@supabase/supabase-js'

export type TeamMember = { id: string; full_name: string | null; role: 'admin' | 'sales' }

export async function getTeam(client: SupabaseClient): Promise<TeamMember[]> {
  const { data, error } = await client.rpc('crm_team')
  if (error) throw error
  return (data ?? []) as TeamMember[]
}

export async function getMe(client: SupabaseClient): Promise<TeamMember | null> {
  const { data } = await client.auth.getClaims()
  const id = data?.claims?.sub
  if (!id) return null
  return (await getTeam(client)).find((m) => m.id === id) ?? null
}
