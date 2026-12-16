import { CrmHeader } from '@/components/layout/CrmHeader'
import { Toaster } from '@/components/ui/toaster'
import { createClient } from '@/lib/supabase/server'
import { getMe } from '@/lib/crm/db'

export const dynamic = 'force-dynamic'

export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe(await createClient())
  return (
    <div className="min-h-dvh bg-neutral-50">
      <CrmHeader userName={me?.full_name ?? ''} role={me?.role ?? null} />
      <Toaster />
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-4 md:ml-60 md:max-w-none md:px-8 md:pb-8 md:pt-8">{children}</main>
    </div>
  )
}
