'use client'

import Link from 'next/link'
import { CaseStatusCell, ReceiptCell } from '@/components/inline/cells'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { NotesPanel } from '@/components/notes/NotesPanel'
import { RecordVisit } from '@/components/search/RecordVisit'
import type { CasePeekData } from '@/lib/peek/types'
import { useT } from '@/i18n/client'
import { PeekHeader } from './PeekHeader'
import { PeekFields } from './parts'

export function CasePeek({ data }: { data: CasePeekData }) {
  const t = useT().cases.peek
  return (
    <>
      <RecordVisit kind="case" id={data.id} label={data.name} />
      <PeekHeader
        title={data.name}
        sub={data.caseType}
        href={`/cases/${data.id}`}
        favorite={{ kind: 'case', target: data.id, initial: data.starred }}
      />
      <div className="space-y-5 p-4">
        <PeekFields
          rows={[
            [t.status, <CaseStatusCell key="status" id={data.id} status={data.status} />],
            [t.receipt, <ReceiptCell key="receipt" caseId={data.id} forms={data.forms} />],
            [
              t.client,
              data.clientId ? (
                <Link key="client" href={`/clients/${data.clientId}`} className="hover:underline">
                  {data.name}
                </Link>
              ) : (
                '—'
              ),
            ],
          ]}
        />
        <TasksPanel tasks={data.tasks} link={{ kind: 'case', id: data.id }} today={data.today} />
        <NotesPanel record={{ kind: 'case', id: data.id }} notes={data.notes} legacy={data.legacyNotes} isAdmin={data.isAdmin} />
      </div>
    </>
  )
}
