import { CrmHeader } from '@/components/layout/CrmHeader'
import { Toaster } from '@/components/ui/toaster'
import { createClient } from '@/lib/supabase/server'
import { getMe } from '@/lib/crm/db'
import { aiEnabled } from '@/actions/ai-assistant'
import { AssistantProvider } from '@/components/ai/AssistantProvider'

export const dynamic = 'force-dynamic'

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe(await createClient())
  const enabled = await aiEnabled()
  const shell = (
    <div className="min-h-dvh bg-neutral-50">
      <CrmHeader userName={me?.full_name ?? ''} role={me?.role ?? null} assistant={enabled} />
      <Toaster />
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-4 md:ml-60 md:max-w-none md:px-8 md:pb-8 md:pt-8">{children}</main>
    </div>
  )
  return enabled ? <AssistantProvider>{shell}</AssistantProvider> : shell
}
