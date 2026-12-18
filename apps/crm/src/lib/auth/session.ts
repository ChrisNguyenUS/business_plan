import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getMe, getTeam } from '@/lib/crm/db'

/**
 * Who is signed in and the CRM team, read once per server request.
 *
 * The layout, the page and the AI check all need them; React's cache() makes
 * them share one answer instead of each asking Supabase again (same pattern as
 * internal_app src/lib/auth/session.ts). Outside a render (server actions)
 * cache() does not share, so each call reads fresh.
 */
export const currentTeam = cache(async () => getTeam(await createClient()))

export const currentMe = cache(async () => getMe(await createClient(), currentTeam))
