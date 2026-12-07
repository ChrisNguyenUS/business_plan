import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'

export interface StaffSession {
  id: string
  email: string | null
  role: string | null
  fullName: string | null
}

/**
 * Who is signed in, and their profile role, read once per server request.
 *
 * The layout, the page and its helpers all need this; React's cache() makes
 * them share one answer instead of each asking Supabase again. getClaims()
 * checks the login token's signature on the server (asymmetric keys), so it
 * does not call the Auth server on every page load the way getUser() does.
 * Writes that need a fresh check can still call getUser() themselves.
 */
export const getStaffSession = cache(async (): Promise<StaffSession | null> => {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getClaims()
  const id = data?.claims?.sub
  if (error || !id) return null

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, role')
    .eq('id', id)
    .maybeSingle()

  return {
    id,
    email: typeof data.claims.email === 'string' ? data.claims.email : null,
    role: (profile?.role as string | undefined) ?? null,
    fullName: (profile?.full_name as string | undefined) ?? null,
  }
})
