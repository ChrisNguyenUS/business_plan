'use client'

import { createContext, useContext } from 'react'
import type { TimeZone } from '@/lib/crm/stages'

const Ctx = createContext<TimeZone>('America/Chicago')

/** The signed-in staff member's own zone (profiles.timezone), set once in the CRM layout. */
export function TimeZoneProvider({ tz, children }: { tz: TimeZone; children: React.ReactNode }) {
  return <Ctx.Provider value={tz}>{children}</Ctx.Provider>
}

export function useTimeZone(): TimeZone {
  return useContext(Ctx)
}
