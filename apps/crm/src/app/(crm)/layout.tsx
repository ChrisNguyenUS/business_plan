import { CrmHeader } from '@/components/layout/CrmHeader'
import { Toaster } from '@/components/ui/toaster'
import { createClient } from '@/lib/supabase/server'
import { DEFAULT_TIMEZONE, getMe } from '@/lib/crm/db'
import { memberLabel } from '@/lib/crm/team'
import { TimeZoneProvider } from '@/components/time/TimeZoneContext'
import { aiEnabled } from '@/actions/ai-assistant'
import { AssistantProvider } from '@/components/ai/AssistantProvider'

export const dynamic = 'force-dynamic'

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe(await createClient())
  const enabled = await aiEnabled()
  const shell = (
    <TimeZoneProvider tz={me?.timezone ?? DEFAULT_TIMEZONE}>
    <div className="min-h-dvh bg-[#fafafc]">
      <CrmHeader userName={me ? memberLabel(me) : ''} role={me?.role ?? null} assistant={enabled} />
      <Toaster />
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-4 md:ml-64 md:max-w-none md:px-8 md:pb-8 md:pt-8">{children}</main>
    </div>
    </TimeZoneProvider>
  )
  return enabled ? <AssistantProvider>{shell}</AssistantProvider> : shell
}
