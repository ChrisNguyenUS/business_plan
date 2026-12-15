import { createClient } from '@/lib/supabase/server'
import { getStaffSession } from '@/lib/auth/session'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { CommandMenu } from '@/components/search/CommandMenu'
import AppSidebar from '@/components/layout/AppSidebar'
import { MobileNavBar } from '@/components/layout/MobileNavBar'
import { getPendingDeletionCount } from '@/actions/deletion-requests'
import { getFavoriteLinks } from '@/actions/views'
import { countDueTasks } from '@/lib/tasks/tasks-db'
import { countUnreadClientMessages } from '@/lib/eb3/messages-db'
import { runDueReminders } from '@/lib/tasks/reminders'
import { todayInTexas } from '@/lib/tasks/dates'
import { isAiConfigured } from '@/lib/ai/openrouter'
import { AssistantProvider } from '@/components/ai/AssistantProvider'
import { I18nProvider } from '@/i18n/client'
import { getLang } from '@/i18n/server'

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Shared with the page below (cache()): one auth + profile read per request.
  const session = await getStaffSession()
  if (!session) redirect('/login')

  // Defense-in-depth, allowlist like the proxy (src/proxy.ts): only admin and staff get in
  if (session.role !== 'admin' && session.role !== 'staff') redirect('/login')

  const supabase = await createClient()
  const isAdmin = session.role === 'admin'
  const displayName = session.fullName || session.email?.split('@')[0] || 'Staff'
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((n: string) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  // Admins see how many deletion requests wait for them; everyone sees their favorites.
  // Nav extras must never take the whole app down: on error, show none.
  // Due reminders run first so the bell already has today's rows.
  await runDueReminders(supabase)
  const [pendingDeletions, favorites, dueTasks, unreadMessages] = await Promise.all([
    isAdmin
      ? getPendingDeletionCount().catch((error: unknown) => {
          console.error('[layout] pending deletion count failed', error)
          return 0
        })
      : 0,
    getFavoriteLinks().catch((error: unknown) => {
      console.error('[layout] favorites failed', error)
      return []
    }),
    countDueTasks(supabase, todayInTexas(new Date())).catch((error: unknown) => {
      console.error('[layout] due task count failed', error)
      return 0
    }),
    countUnreadClientMessages(supabase).catch((error: unknown) => {
      console.error('[layout] unread message count failed', error)
      return 0
    }),
  ])

  // The sidebar remembers expanded/collapsed in the shadcn "sidebar_state" cookie.
  const lang = await getLang()
  const sidebarOpen = (await cookies()).get('sidebar_state')?.value !== 'false'

  const shell = (
    <SidebarProvider
      defaultOpen={sidebarOpen}
      className="bg-canvas"
      style={{ '--sidebar-width': '220px' } as React.CSSProperties}
    >
      <AppSidebar
        displayName={displayName}
        initials={initials}
        isAdmin={isAdmin}
        pendingDeletions={pendingDeletions}
        dueTasks={dueTasks}
        unreadMessages={unreadMessages}
        favorites={favorites}
      />
      <SidebarInset className="h-svh md:h-[calc(100svh-1rem)] overflow-hidden border border-line md:peer-data-[variant=inset]:rounded-lg md:peer-data-[variant=inset]:shadow-none">
        <MobileNavBar />
        <div className="flex-1 overflow-auto p-6">{children}</div>
      </SidebarInset>
      <CommandMenu isAdmin={isAdmin} favorites={favorites} />
    </SidebarProvider>
  )

  // The assistant exists only where the model is configured (and only for staff: this layout already refuses clients).
  return <I18nProvider lang={lang}>{isAiConfigured() ? <AssistantProvider>{shell}</AssistantProvider> : shell}</I18nProvider>
}
