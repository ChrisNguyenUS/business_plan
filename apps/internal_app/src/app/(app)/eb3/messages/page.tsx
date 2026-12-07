import { MessageSquare } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Eb3MessageInbox } from '@/components/eb3/Eb3MessageInbox'
import { getMessageInbox } from '@/actions/eb3-messages'

export const dynamic = 'force-dynamic'

export default async function Eb3MessagesPage() {
  const rows = await getMessageInbox().catch((error: unknown) => {
    console.error('[eb3] message inbox failed', error)
    return null
  })
  return (
    <>
      <PageHeader icon={MessageSquare} title="Client messages" breadcrumb={[{ label: 'EB-3', href: '/eb3' }]} />
      {rows === null ? (
        <p role="alert" className="text-sm text-red-600">Could not load messages. Reload the page.</p>
      ) : (
        <Eb3MessageInbox rows={rows} />
      )}
    </>
  )
}
