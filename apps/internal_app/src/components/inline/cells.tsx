'use client'

import { Chip } from '@/components/ui/chip'
import { MutedText } from '@/components/ui/cells'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import CaseStatusChip from '@/components/cases/CaseStatusChip'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import { saveCaseStatus, saveClientField, saveEb3Field, saveEb3Stage, saveReceiptNumber } from '@/actions/inline'
import { parseField, type ClientField, type Eb3Field } from '@/lib/inline/fields'
import { CASE_STATUSES, CASE_STATUS_TITLES } from '@/types'
import { STAGE_LABELS, stagesForPath, type Eb3Path, type Eb3Stage } from '@/lib/eb3/stages'
import { useLang, useT } from '@/i18n/client'
import { formatDate } from '@/i18n/format'
import { InlineText } from './InlineText'
import { InlineSelect } from './InlineSelect'

// Per-field wrappers: the server pages pass data only (ids, values), these
// bind the right rule and action. Each cell is keyed by the server value, so
// a fresh value from the server remounts it.

function chip(value: string) {
  return (
    <Chip>
      <span className="truncate">{value}</span>
    </Chip>
  )
}

export function ClientFieldCell({ id, field, value }: { id: string; field: ClientField; value: string | null }) {
  const t = useT().list.inline
  return (
    <InlineText
      key={value ?? ''}
      label={t.fields[field]}
      value={value}
      validate={(raw) => parseField(field, raw)}
      onSave={(next) => saveClientField(id, field, next)}
      render={field === 'a_number' ? (v) => `A# ${v}` : chip}
    />
  )
}

export function Eb3FieldCell({ id, field, value }: { id: string; field: Eb3Field; value: string | null }) {
  const t = useT().list.inline
  const lang = useLang()
  return (
    <InlineText
      key={value ?? ''}
      label={t.fields[field]}
      value={value}
      type={field === 'priority_date' ? 'date' : 'text'}
      validate={(raw) => parseField(field, raw)}
      onSave={(next) => saveEb3Field(id, field, next)}
      render={field === 'priority_date' ? (v) => formatDate(v, lang) : undefined}
    />
  )
}

export function CaseStatusCell({ id, status }: { id: string; status: string }) {
  const dict = useT()
  const t = dict.list.inline
  const options = CASE_STATUSES.map((value) => ({ value, label: dict.statuses.case[value] ?? CASE_STATUS_TITLES[value] }))
  return (
    <InlineSelect
      key={status}
      label={t.status}
      value={status}
      options={options}
      render={(v) => <CaseStatusChip status={v} />}
      onSave={(next) => saveCaseStatus(id, next)}
    />
  )
}

export function Eb3StageCell({ id, stage, path }: { id: string; stage: Eb3Stage; path: Eb3Path }) {
  const dict = useT()
  const t = dict.list.inline
  return (
    <InlineSelect
      key={stage}
      label={t.stage}
      value={stage}
      options={stagesForPath(path).map((value) => ({ value, label: dict.statuses.eb3Stage[value] ?? STAGE_LABELS[value] }))}
      render={(v) => <Eb3StageChip stage={v as Eb3Stage} />}
      onSave={(next) => saveEb3Stage(id, next)}
    />
  )
}

export function ReceiptCell({
  caseId,
  forms,
}: {
  caseId: string
  forms: { id: string; formType: string; receipt: string | null }[]
}) {
  const t = useT().list.inline
  if (forms.length === 0) return <MutedText>{t.noForms}</MutedText>
  const receipts = forms.map((form) => form.receipt).filter((r): r is string => Boolean(r))
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t.editReceipts}
          className="max-w-full cursor-text truncate rounded-sm px-0.5 text-left font-mono text-xs outline-none hover:ring-1 hover:ring-line focus-visible:ring-2 focus-visible:ring-ring"
        >
          {receipts.length > 0 ? receipts.slice(0, 2).join(', ') : <span className="text-fg-tertiary">—</span>}
        </button>
      </PopoverTrigger>
      {/* The popover unmounts on an outside press before the browser blurs the
          input, so blur it first: InlineText saves on blur. */}
      <PopoverContent
        onPointerDownOutside={() => {
          const active = document.activeElement
          if (active instanceof HTMLElement) active.blur()
        }}
      >
        <p className="mb-2 text-xs font-medium text-fg-secondary">{t.receiptNumbers}</p>
        <ul className="space-y-1.5">
          {forms.map((form) => {
            const name = form.formType.toUpperCase()
            return (
              <li key={form.id} className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-xs text-fg-secondary">{name}</span>
                <InlineText
                  key={form.receipt ?? ''}
                  label={t.receiptOf(name)}
                  value={form.receipt}
                  className="font-mono text-xs"
                  validate={(raw) => parseField('receipt_number', raw)}
                  onSave={(next) => saveReceiptNumber(caseId, form.id, next)}
                />
              </li>
            )
          })}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
