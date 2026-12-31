// apps/crm/src/components/prospects/detail/InlineEdit.tsx
// Building blocks of the prospect page cards: view rows, quick actions, and the
// edit-in-place state each card keeps on its own (hybrid editing).
'use client'

import { useEffect, useState, useTransition } from 'react'
import type { LucideIcon } from 'lucide-react'
import { LoaderCircle, Pencil, X } from 'lucide-react'
import { saveProspectSection } from '@/actions/prospects'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toaster'
import type { ProspectSection } from '@/lib/crm/types'
import { actionErrorMessage } from '@/lib/crm/action-error'
import { vi } from '@/i18n/vi'

/** One card of the left column. The header holds Sửa (view) or a close button (edit). */
export function SectionCard({ icon: Icon, title, canEdit, editing, onEdit, onClose, children }: {
  icon: LucideIcon; title: string; canEdit: boolean; editing: boolean; onEdit: () => void; onClose: () => void; children: React.ReactNode
}) {
  return (
    <section className={`rounded-xl border bg-white transition-colors ${editing ? 'border-brand-300 ring-3 ring-brand-500/10' : 'border-neutral-200'}`}>
      <header className="flex min-h-12 items-center justify-between gap-2 px-4 pt-2">
        <h2 className="flex items-center gap-2.5 text-[15px] font-semibold text-neutral-900">
          <Icon className="size-[18px] text-brand-600" aria-hidden /> {title}
        </h2>
        {editing ? (
          <button type="button" onClick={onClose} aria-label={vi.inline.close} className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900">
            <X className="size-4" aria-hidden />
          </button>
        ) : canEdit ? (
          <button type="button" onClick={onEdit} className="flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-brand-700 hover:bg-brand-50 hover:text-brand-800">
            <Pencil className="size-3.5" aria-hidden /> {vi.inline.edit}
          </button>
        ) : null}
      </header>
      <div className="@container px-4 pb-4 pt-1">{children}</div>
    </section>
  )
}

/** Label | value | actions. An empty value reads "Chưa cập nhật" and gets no actions. */
export function InfoRow({ label, value, actions }: { label: string; value: React.ReactNode; actions?: React.ReactNode }) {
  const empty = value === null || value === undefined || value === ''
  return (
    <div className="grid min-h-10 grid-cols-[8.5rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-neutral-100 py-1 text-sm last:border-b-0">
      <dt className="text-neutral-500">{label}</dt>
      <dd className={`min-w-0 break-words ${empty ? 'text-neutral-400' : 'text-neutral-900'}`}>{empty ? vi.inline.empty : value}</dd>
      <div className="flex items-center gap-1">{!empty && actions}</div>
    </div>
  )
}

const actionClass = 'flex size-8 items-center justify-center rounded-lg border border-neutral-200 text-brand-700 transition-colors hover:border-brand-300 hover:bg-brand-50'

/** Small icon action next to a value (call, email, open link, copy). */
export function QuickAction({ label, icon: Icon, href, external, onClick }: { label: string; icon: LucideIcon; href?: string; external?: boolean; onClick?: () => void }) {
  if (href)
    return (
      <a href={href} onClick={onClick} aria-label={label} title={label} className={actionClass} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
        <Icon className="size-4" aria-hidden />
      </a>
    )
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={actionClass}>
      <Icon className="size-4" aria-hidden />
    </button>
  )
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast('success', vi.inline.copied)
  } catch {
    toast('error', vi.inline.copyFailed)
  }
}

/** Hủy / Lưu under an edited card. Lưu stays off until something changed. */
export function InlineEditActions({ pending, dirty, onCancel, onSave, saveLabel = vi.inline.save }: { pending: boolean; dirty: boolean; onCancel: () => void; onSave: () => void; saveLabel?: string }) {
  return (
    <div className="mt-4 flex justify-end gap-2">
      <Button type="button" variant="outline" className="min-h-9 px-4" disabled={pending} onClick={onCancel}>{vi.inline.cancel}</Button>
      <Button type="button" disabled={pending || !dirty} onClick={onSave} className="min-h-9 min-w-20 bg-brand-600 px-4 text-white hover:bg-brand-700">
        {pending ? <><LoaderCircle className="size-4 animate-spin" aria-hidden /> {vi.inline.saving}</> : saveLabel}
      </Button>
    </div>
  )
}

/** Warns before closing the tab while a card holds unsaved changes. */
export function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
}

/**
 * Edit state of one card: open/close, save through saveProspectSection, errors.
 * `draft` is the card's own form state; the card compares it with the saved
 * values to know whether it is dirty.
 */
export function useSectionEdit<T extends Record<string, unknown>>(prospectId: string, section: ProspectSection, saved: () => T, toForm: (d: T) => Record<string, string>) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<T>(saved)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()
  const dirty = editing && JSON.stringify(toForm(draft)) !== JSON.stringify(toForm(saved()))
  useUnsavedGuard(dirty)

  function open() {
    setDraft(saved())
    setFieldErrors({})
    setError('')
    setEditing(true)
  }

  function cancel() {
    if (dirty && !window.confirm(vi.inline.discard)) return
    setEditing(false)
  }

  function set<K extends keyof T>(key: K, value: T[K]) {
    setDraft((d) => ({ ...d, [key]: value }))
    if (fieldErrors[key as string]) setFieldErrors((e) => { const n = { ...e }; delete n[key as string]; return n })
  }

  function save(onBeforeSave?: () => Promise<boolean>) {
    setError('')
    startTransition(async () => {
      try {
        if (onBeforeSave && !(await onBeforeSave())) return
        const form = new FormData()
        for (const [k, v] of Object.entries(toForm(draft))) form.set(k, v)
        const r = await saveProspectSection(prospectId, section, form)
        if (!r.ok) {
          setFieldErrors(r.fieldErrors ?? {})
          setError(r.fieldErrors ? vi.inline.fixErrors : r.error)
          return
        }
        setEditing(false)
        toast('success', vi.inline.saved)
      } catch (e) {
        setError(actionErrorMessage(e))
      }
    })
  }

  return { editing, draft, set, setDraft, dirty, fieldErrors, setFieldErrors, error, pending, open, cancel, save }
}

/** Label on the left, control on the right (stacks on narrow cards), like the view rows. */
export function EditRow({ label, htmlFor, required, error, stacked, children }: { label: string; htmlFor: string; required?: boolean; error?: string; stacked?: boolean; children: React.ReactNode }) {
  return (
    <div className={stacked ? 'grid min-w-0 gap-1.5 py-1.5' : 'grid gap-1.5 py-1.5 @md:grid-cols-[8.5rem_minmax(0,1fr)] @md:items-start @md:gap-3'}>
      <label htmlFor={htmlFor} className={stacked ? 'text-[13px] font-medium text-neutral-700' : 'text-sm text-neutral-600 @md:pt-2.5'}>
        {label}{required && <span className="ml-0.5 text-red-500" aria-hidden>*</span>}
      </label>
      <div className="min-w-0">
        {children}
        {error && <p id={`${htmlFor}-error`} className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
    </div>
  )
}

export function FormError({ message }: { message: string }) {
  if (!message) return null
  return <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p>
}
