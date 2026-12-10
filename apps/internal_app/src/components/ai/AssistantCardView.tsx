'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { CATEGORY_LABELS, PATH_LABELS } from '@/lib/eb3/stages'
import { recordHref } from '@/lib/peek/param'
import type { AssistantCard, CardField } from '@/lib/ai/assistant/tools'
import type { CardState } from './assistant-context'

// A card is a draft. Every value is editable; nothing is saved until Create,
// and the server re-checks all of it then.

const INPUT =
  'w-full rounded-md border border-input bg-transparent px-2 py-1 text-sm outline-none placeholder:text-fg-tertiary focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

function optionLabel(key: string, value: string): string {
  if (key === 'path') return PATH_LABELS[value as keyof typeof PATH_LABELS] ?? value
  if (key === 'category') return CATEGORY_LABELS[value as keyof typeof CATEGORY_LABELS] ?? value
  if (key === 'form_type') return value.toUpperCase()
  return value.charAt(0).toUpperCase() + value.slice(1)
}

function FieldRow({ cardId, field, value, onChange, disabled }: { cardId: string; field: CardField; value: string; onChange: (v: string) => void; disabled: boolean }) {
  const id = `${cardId}-${field.key}`
  const common = { id, value, disabled, onChange: (e: { target: { value: string } }) => onChange(e.target.value) }
  return (
    <div className="space-y-0.5">
      <label htmlFor={id} className="text-xs text-fg-tertiary">
        {field.label}
        {field.required && <span aria-hidden> *</span>}
      </label>
      {field.type === 'enum' ? (
        <select {...common} className={INPUT}>
          <option value="" />
          {field.options?.map((o) => (
            <option key={o} value={o}>
              {optionLabel(field.key, o)}
            </option>
          ))}
        </select>
      ) : field.type === 'textarea' ? (
        <textarea {...common} rows={3} className={INPUT} />
      ) : (
        <input {...common} type={field.type === 'date' ? 'date' : 'text'} className={INPUT} />
      )}
      {field.before !== undefined && <p className="text-xs text-fg-tertiary">Before: {field.before === '' ? '(empty)' : field.before}</p>}
      {field.flag === 'invalid' && <p className="text-xs text-amber-700">Could not read “{field.raw}”. Type it in.</p>}
      {field.flag === 'check' && value === field.value && <p className="text-xs text-amber-700">Check this date: it could be read two ways.</p>}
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
  if (state?.status === 'dismissed') return null
  const saved = state?.status === 'saved' ? state.created : null
  const busy = state?.status === 'busy'
  const valueOf = (f: CardField) => edits[f.key] ?? f.value
  const missing = card.fields.some((f) => f.required && valueOf(f).trim() === '')

  return (
    <section aria-label={card.title} className="space-y-2 rounded-lg border border-line bg-background p-3 text-sm">
      <p className="font-medium text-fg">
        {card.title}
        {card.recordRef?.label && <span className="font-normal text-fg-tertiary"> · {card.recordRef.label}</span>}
      </p>
      {card.duplicates && card.duplicates.length > 0 && (
        <div role="note" className="space-y-1 rounded-md bg-amber-50 p-2 text-xs text-amber-900">
          <p className="font-medium">Có thể trùng:</p>
          <ul className="space-y-0.5">
            {card.duplicates.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2">
                <span className="truncate">
                  {d.label}
                  {d.sub ? ` — ${d.sub}` : ''}
                </span>
                <Link href={recordHref({ kind: 'client', id: d.id })} className="shrink-0 underline">
                  Open
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="space-y-2">
        {card.fields.map((f) => (
          <FieldRow key={f.key} cardId={card.id} field={f} value={valueOf(f)} onChange={(v) => onEdit(f.key, v)} disabled={busy || saved !== null} />
        ))}
      </div>
      {saved ? (
        <p className="text-xs text-fg-secondary">
          Created
          {saved.href && (
            <>
              {' — '}
              <Link href={saved.href} className="underline">
                Open ↗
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
          <div className="flex gap-1.5">
            <Button type="button" size="sm" disabled={busy || missing} onClick={onConfirm}>
              {card.duplicates && card.duplicates.length > 0 ? 'Create anyway' : 'Create'}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onDismiss}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
