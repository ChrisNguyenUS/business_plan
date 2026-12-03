import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { timeAgo } from '@/lib/utils'
import { Bell } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { EmptyState } from '@/components/ui/empty-state'
import { Button } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

export default async function NotificationsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: notifications } = await supabase
    .from('notifications')
    .select('*, case:cases(id, primary_client:clients!cases_primary_client_id_fkey(first_name, last_name))')
    .eq('staff_id', user?.id)
    .order('created_at', { ascending: false })
    .limit(50)

  const items = notifications ?? []
  const unreadCount = items.filter((n: any) => !n.read).length

  return (
    <>
      <PageHeader
        icon={Bell}
        title="Notifications"
        actions={<span className="text-xs text-fg-tertiary">{unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}</span>}
      />
      <div className="max-w-3xl">
        {items.length === 0 ? (
          <EmptyState icon={Bell} title="No notifications yet" />
        ) : (
          <ul className="divide-y divide-line-light rounded-lg border border-line">
            {items.map((n: any) => (
              <li key={n.id} className="flex items-start justify-between gap-4 px-4 py-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    aria-hidden
                    className={`mt-1.5 size-1.5 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-brand'}`}
                  />
                  <div className="min-w-0">
                    <p className={`text-sm ${n.read ? 'text-fg-secondary' : 'font-medium text-fg'}`}>{n.message}</p>
                    {n.case?.id && (
                      <p className="mt-0.5 text-xs text-fg-tertiary">
                        Case #{n.case.id.slice(0, 8).toUpperCase()}
                        {n.case.primary_client &&
                          ` · ${n.case.primary_client.last_name}, ${n.case.primary_client.first_name}`}
                      </p>
                    )}
                    <p className="mt-0.5 text-xs text-fg-tertiary">{timeAgo(n.created_at)}</p>
                  </div>
                </div>
                {n.case?.id && (
                  <Button asChild variant="ghost" size="xs">
                    <Link href={`/cases/${n.case.id}`}>View case</Link>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
