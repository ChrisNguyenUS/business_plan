'use client'

import Link from 'next/link'
import CaseStatusChip from '@/components/cases/CaseStatusChip'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import { ClientFieldCell } from '@/components/inline/cells'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import { NotesPanel } from '@/components/notes/NotesPanel'
import { RecordVisit } from '@/components/search/RecordVisit'
import { formatDate } from '@/i18n/format'
import { useLang, useT } from '@/i18n/client'
import type { ClientPeekData } from '@/lib/peek/types'
import { PeekHeader } from './PeekHeader'
import { PeekFields, PeekSection } from './parts'

export function ClientPeek({ data }: { data: ClientPeekData }) {
  const t = useT().clients.peek
  const lang = useLang()
  return (
    <>
      <RecordVisit kind="client" id={data.id} label={data.name} />
      <PeekHeader
        title={data.name}
        sub={data.aNumber ? `A# ${data.aNumber}` : null}
        href={`/clients/${data.id}`}
        favorite={{ kind: 'client', target: data.id, initial: data.starred }}
      />
      <div className="space-y-5 p-4">
        <PeekFields
          rows={[
            [t.phone, <ClientFieldCell key="phone" id={data.id} field="phone" value={data.phone} />],
            [t.email, <ClientFieldCell key="email" id={data.id} field="email" value={data.email} />],
            [t.aNumber, <ClientFieldCell key="a_number" id={data.id} field="a_number" value={data.aNumber} />],
            [t.dateOfBirth, data.dateOfBirth ? formatDate(data.dateOfBirth, lang) : '—'],
            [t.address, data.address ?? '—'],
          ]}
        />
        <PeekSection title={t.cases}>
          {data.cases.length === 0 ? (
            <p className="text-sm text-fg-tertiary">{t.noCases}</p>
          ) : (
            <ul className="space-y-1">
              {data.cases.map((c) => (
                <li key={c.id}>
                  <Link href={`/cases/${c.id}`} className="flex items-center gap-2 text-sm hover:underline">
                    {c.caseType} <CaseStatusChip status={c.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </PeekSection>
        {data.eb3.length > 0 && (
          <PeekSection title={t.eb3}>
            <ul className="space-y-1">
              {data.eb3.map((e) => (
                <li key={e.id}>
                  <Link href={`/eb3/${e.id}`} className="flex items-center gap-2 text-sm hover:underline">
                    {t.eb3Case} <Eb3StageChip stage={e.stage} />
                  </Link>
                </li>
              ))}
            </ul>
          </PeekSection>
        )}
        <TasksPanel tasks={data.tasks} link={{ kind: 'client', id: data.id }} today={data.today} />
        <NotesPanel record={{ kind: 'client', id: data.id }} notes={data.notes} legacy={data.legacyNotes} isAdmin={data.isAdmin} />
      </div>
    </>
  )
}
