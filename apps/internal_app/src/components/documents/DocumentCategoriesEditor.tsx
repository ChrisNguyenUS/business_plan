'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { archiveDocumentCategory, saveDocumentCategory } from '@/actions/document-categories'
import { useT, useErr } from '@/i18n/client'
import type { DocumentCategory } from '@/lib/eb3/documents'

const FIELD =
  'w-full rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

function CategoryForm({ category, onDone }: { category: DocumentCategory | null; onDone: () => void }) {
  const t = useT().documents.categories
  const tr = useErr()
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const key = category?.id ?? 'new'
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setError(null)
    startTransition(async () => {
      const result = await saveDocumentCategory(category?.id ?? null, data)
      if (!result.ok) return setError(tr(result.error))
      if (!category) form.reset()
      onDone()
    })
  }
  return (
    <form onSubmit={submit} className="grid gap-2 sm:grid-cols-[1fr_1fr_6rem_auto] sm:items-end">
      <div className="space-y-1">
        <label htmlFor={`en-${key}`} className="text-xs text-fg-secondary">{t.englishName}</label>
        <input id={`en-${key}`} name="name_en" defaultValue={category?.name_en ?? ''} className={FIELD} />
      </div>
      <div className="space-y-1">
        <label htmlFor={`vi-${key}`} className="text-xs text-fg-secondary">{t.vietnameseName}</label>
        <input id={`vi-${key}`} name="name_vi" defaultValue={category?.name_vi ?? ''} className={FIELD} />
      </div>
      <div className="space-y-1">
        <label htmlFor={`pos-${key}`} className="text-xs text-fg-secondary">{t.order}</label>
        <input id={`pos-${key}`} name="position" inputMode="numeric" defaultValue={category ? String(category.position) : ''} className={FIELD} />
      </div>
      <Button type="submit" size="sm" disabled={pending}>{category ? t.save : t.add}</Button>
      {error && <p role="alert" className="text-sm text-red-600 sm:col-span-4">{error}</p>}
    </form>
  )
}

/** Admins rename, reorder and archive categories; none is ever deleted (requests point at them). */
export function DocumentCategoriesEditor({ categories }: { categories: DocumentCategory[] }) {
  const t = useT().documents.categories
  const tr = useErr()
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function toggle(c: DocumentCategory) {
    setError(null)
    startTransition(async () => {
      const result = await archiveDocumentCategory(c.id, !c.archived)
      if (!result.ok) setError(tr(result.error))
    })
  }

  return (
    <div className="space-y-4">
      <section aria-label={t.newCategory} className="rounded-lg border border-line bg-background p-4">
        <CategoryForm category={null} onDone={() => undefined} />
      </section>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <ul className="divide-y divide-line-light rounded-lg border border-line bg-background">
        {categories.map((c) => (
          <li key={c.id} className="px-4 py-2.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-fg">{c.name_en}</p>
                <p className="text-xs text-fg-tertiary">
                  <span>{c.name_vi}</span>
                  {[t.orderOf(c.position), c.system_key ? t.usedBySystem : null, c.archived ? t.archived : null]
                    .filter(Boolean)
                    .map((part) => ` · ${part}`)
                    .join('')}
                </p>
              </div>
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" aria-label={t.edit(c.name_en)} onClick={() => setEditing(editing === c.id ? null : c.id)}>
                  {editing === c.id ? t.close : t.editShort}
                </Button>
                {!c.system_key && (
                  <Button variant="ghost" size="sm" aria-label={c.archived ? t.restoreNamed(c.name_en) : t.archiveNamed(c.name_en)} onClick={() => toggle(c)} disabled={pending}>
                    {c.archived ? t.restore : t.archive}
                  </Button>
                )}
              </div>
            </div>
            {editing === c.id && (
              <div className="mt-3">
                <CategoryForm category={c} onDone={() => setEditing(null)} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
