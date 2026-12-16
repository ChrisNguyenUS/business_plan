'use client'

import Link from 'next/link'
import { Check } from 'lucide-react'
import type { AssistantCard, CardField } from '@/lib/ai/cards'
import { vi } from '@/i18n/vi'
import { useAssistant } from './AssistantProvider'

const INPUT = 'min-h-11 w-full rounded-lg border bg-white px-3 text-base disabled:opacity-60'

function borderOf(f: CardField): string {
  if (f.flag === 'invalid') return 'border-red-400'
  if (f.flag === 'check') return 'border-amber-400'
  return 'border-neutral-200'
}

function FieldInput({ cardId, field, value, error, disabled, onChange }: { cardId: string; field: CardField; value: string; error?: string; disabled: boolean; onChange: (v: string) => void }) {
  const id = `${cardId}-${field.key}`
  const cls = `${INPUT} ${borderOf(field)}`
  const label = (
    <label htmlFor={id} className="text-sm font-medium">
      {field.label}
      {field.required && ' *'}
    </label>
  )
  let control: React.ReactNode
  if (field.type === 'enum') {
    control = (
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={cls}>
        <option value="" />
        {field.options?.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    )
  } else if (field.type === 'multi') {
    const chosen = value.split(',').filter(Boolean)
    control = (
      <div id={id} role="group" aria-label={field.label} className="flex flex-wrap gap-2">
        {field.options?.map((o) => (
          <label key={o.value} className="flex min-h-10 items-center gap-2 rounded-full border border-neutral-200 px-3 text-sm has-[:checked]:border-violet-600 has-[:checked]:bg-violet-50 has-[:checked]:text-violet-700">
            <input
              type="checkbox"
              className="sr-only"
              disabled={disabled}
              checked={chosen.includes(o.value)}
              onChange={(e) => onChange((e.target.checked ? [...chosen, o.value] : chosen.filter((c) => c !== o.value)).join(','))}
            />
            {o.label}
          </label>
        ))}
      </div>
    )
  } else if (field.type === 'boolean') {
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input id={id} type="checkbox" disabled={disabled} checked={value === 'true'} onChange={(e) => onChange(e.target.checked ? 'true' : '')} className="size-5" />
          {field.label}
        </label>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
    )
  } else if (field.type === 'textarea') {
    control = <textarea id={id} rows={3} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={`${cls} py-2`} />
  } else {
    // 'datetime' values are wall time in the user's own zone (YYYY-MM-DDTHH:mm): bound as-is, never converted.
    const type = field.type === 'date' ? 'date' : field.type === 'datetime' ? 'datetime-local' : 'text'
    control = <input id={id} type={type} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={cls} />
  }
  return (
    <div className="flex flex-col gap-1">
      {label}
      {control}
      {field.before !== undefined && field.before !== '' && (
        <p className="text-xs text-neutral-500">
          {vi.ai.before} {field.before}
        </p>
      )}
      {field.flag === 'check' && <p className="text-xs text-amber-700">{vi.ai.check}</p>}
      {field.flag === 'invalid' && (
        <p className="text-xs text-red-600">
          {vi.ai.unreadable}
          {field.raw ? `: ${field.raw}` : ''}
        </p>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  )
}

export function AssistantCardView({ card }: { card: AssistantCard }) {
  const a = useAssistant()
  if (!a) return null
  const state = a.cardStates[card.id]
  if (state?.status === 'dismissed') return null
  const edits = a.edits[card.id] ?? {}
  const saving = state?.status === 'saving'
  const saved = state?.status === 'saved' ? state.created : null
  const locked = saving || saved !== null
  const dupes = card.duplicates ?? []
  const confirmed = a.dupesConfirmed[card.id] === true
  const valueOf = (f: CardField) => edits[f.key] ?? f.value
  const missing = card.fields.some((f) => f.required && valueOf(f).trim() === '')
  const fieldErrors = state?.status === 'error' ? (state.fieldErrors ?? {}) : {}
  const title = card.prospectName ? `${card.title} · ${card.prospectName}` : card.title

  return (
    <section aria-label={title} className="flex w-full flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-3 shadow-sm">
      <p className="font-semibold text-neutral-900">{title}</p>
      {dupes.length > 0 && (
        <div role="note" className="flex flex-col gap-1 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
          <p className="font-medium">{vi.ai.dupes}</p>
          <ul className="flex flex-col gap-0.5">
            {dupes.map((d) => (
              <li key={d.id}>
                <Link href={`/prospects/${d.id}`} className="underline">
                  {d.full_name}
                </Link>
              </li>
            ))}
          </ul>
          <label className="flex min-h-11 items-center gap-2 font-medium">
            <input type="checkbox" disabled={locked} checked={confirmed} onChange={(e) => a.setDupesConfirmed(card.id, e.target.checked)} className="size-5" />
            {vi.ai.dupesConfirm}
          </label>
        </div>
      )}
      {card.fields.map((f) => (
        <FieldInput
          key={f.key}
          cardId={card.id}
          field={f}
          value={valueOf(f)}
          error={fieldErrors[f.key] ?? (f.flag === 'invalid' && edits[f.key] === undefined ? f.error : undefined)}
          disabled={locked}
          onChange={(v) => a.setEdit(card.id, f.key, v)}
        />
      ))}
      {saved ? (
        <p className="flex items-center gap-1 text-sm text-neutral-700">
          <Check className="size-4 text-violet-600" aria-hidden />
          {vi.ai.saved}
          {' · '}
          <Link href={saved.href} className="font-medium text-violet-700 underline">
            {vi.ai.openProspect}
          </Link>
        </p>
      ) : (
        <>
          {state?.status === 'error' && (
            <p role="alert" className="text-sm text-red-600">
              {state.message}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving || missing || (dupes.length > 0 && !confirmed)}
              onClick={() => void a.confirm(card)}
              className="min-h-11 flex-1 rounded-lg bg-violet-600 px-4 text-base font-medium text-white disabled:opacity-50"
            >
              {vi.ai.save}
            </button>
            <button type="button" disabled={saving} onClick={() => a.dismiss(card)} className="min-h-11 rounded-lg px-4 text-base text-neutral-600 hover:bg-neutral-100 disabled:opacity-50">
              {vi.ai.dismiss}
            </button>
          </div>
        </>
      )}
    </section>
  )
}
