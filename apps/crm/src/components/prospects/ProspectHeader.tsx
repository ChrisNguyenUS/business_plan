'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { ChevronLeft, Phone } from 'lucide-react'
import { telHref } from '@/lib/crm/phone'
import type { Prospect, TeamMember } from '@/lib/crm/types'
import { CallButton } from './CallButton'
import { StagePill } from './StagePill'
import { OwnerControl } from './OwnerControl'
import { LogInteractionSheet } from './LogInteractionSheet'
import { LogOpenContext, type LogSheetHandle } from './log-open'
import { ConvertDialog } from './ConvertDialog'
import { DeleteProspectButton } from './DeleteProspectButton'
import { UnsignButton } from './UnsignButton'
import { ConvertOpenContext } from './PipelineCard'
import { isLostReturned } from '@/lib/crm/chat'
import { vi } from '@/i18n/vi'

/** Header plus the page body (children), so cards in the body can open the convert dialog and the log form. */
export function ProspectHeader({ prospect: p, team, isAdmin, openLog = false, children }: { prospect: Prospect; team: TeamMember[]; isAdmin: boolean; openLog?: boolean; children?: React.ReactNode }) {
  const [convertOpen, setConvertOpen] = useState(false)
  const [reused, setReused] = useState(false)
  const logSheet = useRef<LogSheetHandle>(null) // null once signed: no log form then
  const openLogForm = () => logSheet.current?.open()
  return (
    <ConvertOpenContext.Provider value={() => setConvertOpen(true)}>
    <LogOpenContext.Provider value={openLogForm}>
      <header className="flex flex-col gap-3">
        <Link href="/prospects" className="flex min-h-11 w-fit items-center text-sm text-neutral-500 hover:text-neutral-900">
          <ChevronLeft className="size-4" aria-hidden /> {vi.pipeline.back}
        </Link>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold">{p.full_name}</h1>
              <StagePill stage={p.stage} />
              {isLostReturned(p) && <span className="rounded-md bg-sky-50 px-2 py-1 text-xs font-medium text-sky-700">{vi.chat.lostReturned}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-600">
              {p.phone && (
                <a href={telHref(p.phone)} onClick={openLogForm} className="flex items-center gap-1 hover:text-brand-700">
                  <Phone className="size-3.5" aria-hidden /> {p.phone}
                </a>
              )}
              {p.source && <span>{vi.source[p.source]}</span>}
              <OwnerControl prospectId={p.id} ownerId={p.owner_id} team={team} isAdmin={isAdmin} />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {p.phone && <span className="md:hidden"><CallButton phone={p.phone} name={p.full_name} /></span>}
            {p.stage !== 'signed' && <LogInteractionSheet ref={logSheet} prospectId={p.id} stage={p.stage} onPickSigned={() => setConvertOpen(true)} startOpen={openLog} />}
          </div>
        </div>
        {p.converted_client_id !== null ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 p-3 text-sm text-brand-900">
            <span>{vi.detail.converted}</span>
            {reused && <span>{vi.convert.reused}</span>}
            {isAdmin && (p.converted_eb3_case_id ? (
              <a href={`https://app.mannaos.com/eb3/${p.converted_eb3_case_id}`} target="_blank" rel="noopener noreferrer" className="underline">
                {vi.detail.openEb3}
              </a>
            ) : (
              <span>{vi.detail.eb3Missing}</span>
            ))}
            {isAdmin && <UnsignButton prospectId={p.id} />}
          </div>
        ) : (
          <ConvertDialog prospect={p} open={convertOpen} onOpenChange={setConvertOpen} onConverted={(r) => setReused(r.already)} />
        )}
        {isAdmin && p.converted_client_id === null && <DeleteProspectButton prospectId={p.id} />}
      </header>
      {children}
    </LogOpenContext.Provider>
    </ConvertOpenContext.Provider>
  )
}
