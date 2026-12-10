'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, Sparkles } from 'lucide-react'
import { CATEGORY_LABELS, PATH_LABELS } from '@/lib/eb3/stages'
import { recordHref } from '@/lib/peek/param'
import type { AssistantCard, CardField } from '@/lib/ai/assistant/tools'
import type { CardState } from './assistant-context'
import { useLang, useT } from '@/i18n/client'
import { formatDateShort } from '@/i18n/format'
import type { Lang } from '@/i18n/lang'
import type { Dictionary } from '@/i18n/en'

// A card is a draft, shown like a Messenger rich message: filled fields as
// compact rows, inputs only where staff must act (missing, unreadable or
// ambiguous values, or after pressing Sửa). Nothing is saved until Create,
// and the server re-checks all of it then.

const INPUT =
  'w-full rounded-md border border-input bg-background px-2 py-1 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60'
const LINK_BTN = 'text-xs font-medium text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'

function optionLabel(key: string, value: string, options: Dictionary['ai']['options'], statuses: Dictionary['statuses']): string {
  if (options[value] && (key === 'marital_status' || key === 'preferred_language')) return options[value]
  if (key === 'path') return statuses.eb3Path[value] ?? PATH_LABELS[value as keyof typeof PATH_LABELS] ?? value
  if (key === 'category') return statuses.eb3Category[value] ?? CATEGORY_LABELS[value as keyof typeof CATEGORY_LABELS] ?? value
  if (key === 'form_type') return value.toUpperCase()
  return value.charAt(0).toUpperCase() + value.slice(1)
}

/** The other reading of an ambiguous date (day and month swapped), or null. */
function swapDayMonth(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m || +m[3] > 12 || m[2] === m[3]) return null
  return `${m[1]}-${m[3]}-${m[2]}`
}

function displayValue(field: CardField, value: string, lang: Lang, options: Dictionary['ai']['options'], statuses: Dictionary['statuses']): string {
  if (field.type === 'enum') return optionLabel(field.key, value, options, statuses)
  if (field.type === 'date') return formatDateShort(value, lang)
  return value
}

/** Filled values show as plain rows; these always get an input. */
function needsInput(f: CardField): boolean {
  return f.flag !== undefined || (f.required === true && f.value === '')
}

function FieldInput({ cardId, field, value, onChange, disabled }: { cardId: string; field: CardField; value: string; onChange: (v: string) => void; disabled: boolean }) {
  const dict = useT()
  const t = dict.ai
  const lang = useLang()
  const prettyDate = (iso: string) => formatDateShort(iso, lang)
  const id = `${cardId}-${field.key}`
  const common = { id, value, disabled, onChange: (e: { target: { value: string } }) => onChange(e.target.value) }
  const swapped = field.flag === 'check' && value === field.value ? swapDayMonth(field.value) : null
  return (
    <div className="space-y-0.5">
      <label htmlFor={id} className="text-xs text-fg-tertiary">
        {t.fields[field.key] ?? field.label}
        {field.required && <span aria-hidden> *</span>}
      </label>
      {field.type === 'enum' ? (
        <select {...common} className={INPUT}>
          <option value="" />
          {field.options?.map((o) => (
            <option key={o} value={o}>
              {optionLabel(field.key, o, t.options, dict.statuses)}
            </option>
          ))}
        </select>
      ) : field.type === 'textarea' ? (
        <textarea {...common} rows={3} className={INPUT} />
      ) : (
        <input {...common} type={field.type === 'date' ? 'date' : 'text'} className={INPUT} />
      )}
      {field.before !== undefined && <p className="text-xs text-fg-tertiary">{t.card.before}: {field.before === '' ? t.card.empty : field.before}</p>}
      {field.flag === 'invalid' && <p className="text-xs text-amber-700">{t.card.unreadable(field.raw ?? '')}</p>}
      {field.flag === 'check' && value === field.value && (
        <p className="flex flex-wrap items-center gap-x-2 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800">
          <span>{t.card.checkDate(prettyDate(field.value))}</span>
          {swapped && (
            <button type="button" disabled={disabled} className={LINK_BTN} onClick={() => onChange(swapped)}>
              {t.card.changeTo(prettyDate(swapped))}
            </button>
          )}
        </p>
      )}
    </div>
  )
}

export function AssistantCardView({
  card,
  state,
  edits,
  onEdit,
  onConfirm,
  onDismiss,
}: {
  card: AssistantCard
  state: CardState | undefined
  edits: Record<string, string>
  onEdit: (key: string, value: string) => void
  onConfirm: () => void
  onDismiss: () => void
}) {
  const dict = useT()
  const t = dict.ai
  const lang = useLang()
  const [editing, setEditing] = useState(false)
  const [more, setMore] = useState(false)
  if (state?.status === 'dismissed') return null
  const saved = state?.status === 'saved' ? state.created : null
  const busy = state?.status === 'busy'
  const locked = busy || saved !== null
  const valueOf = (f: CardField) => edits[f.key] ?? f.value
  const missing = card.fields.some((f) => f.required && valueOf(f).trim() === '')
  const empties = card.fields.filter((f) => f.value === '' && !needsInput(f))
  const dupes = card.duplicates ?? []

  const input = (f: CardField) => <FieldInput key={f.key} cardId={card.id} field={f} value={valueOf(f)} onChange={(v) => onEdit(f.key, v)} disabled={locked} />

  return (
    <section aria-label={t.titles[card.type] ?? card.title} className="w-full space-y-2 rounded-2xl rounded-bl-md border border-line bg-background p-3 text-sm shadow-sm">
      <div className="flex items-center gap-1.5">
        <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden />
        <p className="min-w-0 flex-1 truncate font-semibold text-fg">
          {t.titles[card.type] ?? card.title}
          {card.recordRef?.label && <span className="font-normal text-fg-tertiary"> · {card.recordRef.label}</span>}
        </p>
        {!saved && (
          <button type="button" className={LINK_BTN} disabled={busy} aria-pressed={editing} onClick={() => setEditing((v) => !v)}>
            {editing ? t.card.done : t.card.edit}
          </button>
        )}
      </div>
      {dupes.length > 0 && (
        <div role="note" className="space-y-1 rounded-md bg-amber-50 p-2 text-xs text-amber-900">
          <p className="font-medium">{t.card.possibleDuplicates}</p>
          <ul className="space-y-0.5">
            {dupes.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2">
                <span className="truncate">
                  {d.label}
                  {d.sub ? ` — ${d.sub}` : ''}
                </span>
                <Link href={recordHref({ kind: 'client', id: d.id })} className="shrink-0 underline">
                  {t.card.open}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="space-y-1.5">
        {card.fields.map((f) => {
          if (f.value === '' && !needsInput(f)) return null
          if (editing || needsInput(f)) return input(f)
          return (
            <div key={f.key} className="flex items-baseline gap-2">
              <span className="w-24 shrink-0 text-xs text-fg-tertiary">{t.fields[f.key] ?? f.label}</span>
              <span className="min-w-0 flex-1 break-words whitespace-pre-wrap text-fg">
                {displayValue(f, valueOf(f), lang, t.options, dict.statuses)}
                {f.before !== undefined && f.before !== '' && <span className="text-xs text-fg-tertiary">{t.card.beforeInline(f.before)}</span>}
              </span>
            </div>
          )
        })}
        {!saved && empties.length > 0 && (
          <>
            {more && empties.map(input)}
            <button type="button" className={LINK_BTN} aria-expanded={more} onClick={() => setMore((v) => !v)}>
              {more ? t.card.showLess : t.card.moreFields(empties.length)}
            </button>
          </>
        )}
      </div>
      {saved ? (
        <p className="flex items-center gap-1 text-xs text-fg-secondary">
          <Check className="size-3.5 text-primary" aria-hidden />
          {t.card.created}
          {saved.href && (
            <>
              {' — '}
              <Link href={saved.href} className="font-medium text-primary underline">
                {t.card.openArrow}
              </Link>
            </>
          )}
        </p>
      ) : (
        <>
          {state?.status === 'error' && (
            <p role="alert" className="text-xs text-destructive">
              {state.message}
            </p>
          )}
          <div className="flex gap-2 pt-0.5">
            <button
              type="button"
              disabled={busy || missing}
              onClick={onConfirm}
              className="h-8 flex-1 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
            >
              {dupes.length > 0 ? t.card.createAnyway : t.card.create}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDismiss}
              className="h-8 rounded-full px-3 text-sm text-fg-secondary outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {t.card.cancel}
            </button>
          </div>
        </>
      )}
    </section>
  )
}
