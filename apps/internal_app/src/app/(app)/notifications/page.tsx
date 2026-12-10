import { createClient } from '@/lib/supabase/server'
import { getStaffSession } from '@/lib/auth/session'
import Link from 'next/link'
import { getLang } from '@/i18n/server'
import { dictionaryFor } from '@/i18n/dictionaries'
import { formatTimeAgo } from '@/i18n/format'
import { Bell } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'
import { taskIdsLinks } from '@/lib/tasks/tasks-db'
import { notificationHref } from '@/lib/tasks/notification-href'

export const dynamic = 'force-dynamic'

export default async function NotificationsPage() {
  const lang = await getLang()
  const t = dictionaryFor(lang)
  const supabase = await createClient()
  const user = await getStaffSession()

  const { data: notifications } = await supabase
    .from('notifications')
    .select('id, created_at, type, message, entity_id, read')
    .eq('staff_id', user?.id)
    .order('created_at', { ascending: false })
    .limit(50)

  type Row = { id: string; created_at: string; type: string; message: string; entity_id: string | null; read: boolean }
  const items = (notifications ?? []) as Row[]
  const unreadCount = items.filter((n) => !n.read).length
  const taskIds = items.filter((n) => n.type === 'task_due' && n.entity_id).map((n) => n.entity_id as string)
  const links = await taskIdsLinks(supabase, taskIds).catch(() => new Map())

  return (
    <>
      <PageHeader
        icon={Bell}
        title={t.nav.notifications}
        navLabel={t.shell.breadcrumb}
        actions={<span className="text-xs text-fg-tertiary">{unreadCount > 0 ? t.notifications.unread(unreadCount) : t.notifications.allCaughtUp}</span>}
      />
      <div className="max-w-3xl">
        {items.length === 0 ? (
          <EmptyState icon={Bell} title={t.notifications.empty} />
        ) : (
          <ul className="divide-y divide-line-light rounded-lg border border-line">
            {items.map((n) => {
              const href = notificationHref(n, links)
              return (
              <li key={n.id} className="flex items-start justify-between gap-4 px-4 py-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    aria-hidden
                    className={`mt-1.5 size-1.5 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-brand'}`}
                  />
                  <div className="min-w-0">
                    <p className={`text-sm ${n.read ? 'text-fg-secondary' : 'font-medium text-fg'}`}>{n.message}</p>
                    <p className="mt-0.5 text-xs text-fg-tertiary">{formatTimeAgo(n.created_at, lang)}</p>
                  </div>
                </div>
                {href && (
                  <Button asChild variant="ghost" size="xs">
                    <Link href={href}>{t.notifications.open}</Link>
                  </Button>
                )}
              </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}
