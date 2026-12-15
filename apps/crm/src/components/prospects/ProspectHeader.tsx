'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ChevronLeft, Phone } from 'lucide-react'
import { telHref } from '@/lib/crm/phone'
import type { Prospect, TeamMember } from '@/lib/crm/types'
import { CallButton } from './CallButton'
import { StagePill } from './StagePill'
import { OwnerControl } from './OwnerControl'
import { LogInteractionSheet } from './LogInteractionSheet'
import { ConvertOpenContext } from './PipelineCard'
import { vi } from '@/i18n/vi'

/** Header plus the page body (children), so cards in the body can open the convert dialog. */
export function ProspectHeader({ prospect: p, team, isAdmin, children }: { prospect: Prospect; team: TeamMember[]; isAdmin: boolean; children?: React.ReactNode }) {
  const [convertOpen, setConvertOpen] = useState(false)
  return (
    <ConvertOpenContext.Provider value={() => setConvertOpen(true)}>
      <header className="flex flex-col gap-3">
        <Link href="/prospects" className="flex min-h-11 w-fit items-center text-sm text-neutral-500 hover:text-neutral-900">
          <ChevronLeft className="size-4" aria-hidden /> {vi.pipeline.back}
        </Link>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold">{p.full_name}</h1>
              <StagePill stage={p.stage} />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-600">
              {p.phone && (
                <a href={telHref(p.phone)} className="flex items-center gap-1 hover:text-violet-700">
                  <Phone className="size-3.5" aria-hidden /> {p.phone}
                </a>
              )}
              {p.source && <span>{vi.source[p.source]}</span>}
              <OwnerControl prospectId={p.id} ownerId={p.owner_id} team={team} isAdmin={isAdmin} />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {p.phone && <span className="md:hidden"><CallButton phone={p.phone} name={p.full_name} /></span>}
            {p.stage !== 'signed' && <LogInteractionSheet prospectId={p.id} stage={p.stage} onPickSigned={() => setConvertOpen(true)} />}
          </div>
        </div>
        {/* Task 10 renders the ConvertDialog / converted banner here, using convertOpen, setConvertOpen and isAdmin. */}
        <span hidden data-convert-open={convertOpen} data-admin={isAdmin} />
      </header>
      {children}
    </ConvertOpenContext.Provider>
  )
}
