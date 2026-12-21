// apps/crm/src/components/prospects/detail/LeadSourceCard.tsx
'use client'

import { BriefcaseBusiness as Briefcase, Megaphone } from 'lucide-react'
import { SERVICES, PICKABLE_SOURCES } from '@/lib/crm/stages'
import type { Prospect, TeamMember } from '@/lib/crm/types'
import { Select, TextInput } from '../FormControls'
import { OwnerControl } from '../OwnerControl'
import { EditRow, FormError, InfoRow, InlineEditActions, SectionCard, useSectionEdit } from './InlineEdit'
import { vi } from '@/i18n/vi'

type Draft = { source: string; source_detail: string; service: string }

const fromProspect = (p: Prospect): Draft => ({ source: p.source ?? '', source_detail: p.source_detail ?? '', service: p.service })
// service: staff never edit it, so it goes back unchanged (the DB trigger only refuses a change).
const toForm = (d: Draft) => ({ source: d.source, source_detail: d.source_detail.trim(), service: d.service })

/**
 * Section B — inline edit of Nguồn + Chi tiết nguồn. Sale phụ trách is not part
 * of the edit: it is the existing OwnerControl (admin select / sale "Nhận khách"),
 * saved on its own, so assignment rules stay where they were.
 */
export function LeadSourceCard({ prospect: p, team, isAdmin, readOnly }: { prospect: Prospect; team: TeamMember[]; isAdmin: boolean; readOnly: boolean }) {
  const s = useSectionEdit(p.id, 'source', () => fromProspect(p), toForm)
  const owner = <OwnerControl prospectId={p.id} ownerId={p.owner_id} team={team} isAdmin={isAdmin} showLabel={false} />

  if (s.editing) {
    return (
      <SectionCard icon={Megaphone} title={vi.inline.sourceTitle} canEdit editing onEdit={s.open} onClose={s.cancel}>
        <div onKeyDown={(e) => { if (e.key === 'Escape') s.cancel() }}>
          <EditRow label={vi.form.sourceLong} htmlFor="lead-source" error={s.fieldErrors.source}>
            <Select name="lead-source" error={s.fieldErrors.source} icon={Megaphone} value={s.draft.source} onChange={(e) => s.set('source', e.target.value)} autoFocus>
              <option value="">{vi.form.none}</option>
              {PICKABLE_SOURCES.map((x) => <option key={x} value={x}>{vi.source[x]}</option>)}
            </Select>
          </EditRow>
          <EditRow label={vi.form.sourceDetailShort} htmlFor="lead-source_detail" error={s.fieldErrors.source_detail}>
            <TextInput name="lead-source_detail" error={s.fieldErrors.source_detail} maxLength={200} placeholder={vi.form.phSourceDetail} value={s.draft.source_detail} onChange={(e) => s.set('source_detail', e.target.value)} />
          </EditRow>
          {isAdmin && (
            <EditRow label={vi.form.serviceLong} htmlFor="lead-service" error={s.fieldErrors.service}>
              <Select name="lead-service" error={s.fieldErrors.service} icon={Briefcase} value={s.draft.service} onChange={(e) => s.set('service', e.target.value)}>
                {SERVICES.map((x) => <option key={x} value={x}>{vi.service[x]}</option>)}
              </Select>
            </EditRow>
          )}
          <div className="grid gap-1.5 py-1.5 text-sm @md:grid-cols-[8.5rem_minmax(0,1fr)] @md:items-center @md:gap-3">
            <span className="text-neutral-600">{vi.inline.owner}</span>
            {owner}
          </div>
        </div>
        <FormError message={s.error} />
        <InlineEditActions pending={s.pending} dirty={s.dirty} onCancel={s.cancel} onSave={() => s.save()} />
      </SectionCard>
    )
  }

  return (
    <SectionCard icon={Megaphone} title={vi.inline.sourceTitle} canEdit={!readOnly} editing={false} onEdit={s.open} onClose={s.cancel}>
      <dl>
        <InfoRow
          label={vi.form.sourceLong}
          value={p.source && <span className="inline-flex rounded-md bg-brand-50 px-2 py-0.5 text-[13px] font-medium text-brand-700">{vi.source[p.source]}</span>}
        />
        <InfoRow label={vi.form.sourceDetailShort} value={p.source_detail} />
        {isAdmin && <InfoRow label={vi.form.serviceLong} value={vi.service[p.service]} />}
        <div className="grid min-h-11 grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-3 py-1 text-sm">
          <dt className="text-neutral-500">{vi.inline.owner}</dt>
          <dd className="min-w-0">{owner}</dd>
        </div>
      </dl>
    </SectionCard>
  )
}
