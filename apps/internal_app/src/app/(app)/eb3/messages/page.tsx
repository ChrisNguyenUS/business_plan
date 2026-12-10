import { MessageSquare } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Eb3MessageInbox } from '@/components/eb3/Eb3MessageInbox'
import { getMessageInbox } from '@/actions/eb3-messages'
import { getT } from '@/i18n/server'

export const dynamic = 'force-dynamic'

export default async function Eb3MessagesPage() {
  const t = await getT()
  const rows = await getMessageInbox().catch((error: unknown) => {
    console.error('[eb3] message inbox failed', error)
    return null
  })
  return (
    <>
      <PageHeader icon={MessageSquare} title={t.eb3.inbox.title} breadcrumb={[{ label: t.nav.eb3, href: '/eb3' }]} navLabel={t.shell.breadcrumb} />
      {rows === null ? (
        <p role="alert" className="text-sm text-red-600">{t.eb3.inbox.loadFailed}</p>
      ) : (
        <Eb3MessageInbox rows={rows} />
      )}
    </>
  )
}
