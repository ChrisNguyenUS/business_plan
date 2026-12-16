// apps/crm/src/components/ui/toaster.tsx
'use client'

import { useSyncExternalStore } from 'react'
import { CircleAlert, CircleCheck, X } from 'lucide-react'

type Toast = { id: number; kind: 'success' | 'error'; message: string }

// Module-level store: the <Toaster /> lives in the CRM layout, so a toast shown
// right before router.push() is still on screen after the page changes.
let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

export function toast(kind: Toast['kind'], message: string) {
  const id = nextId++
  toasts = [...toasts.slice(-2), { id, kind, message }]
  emit()
  setTimeout(() => dismiss(id), kind === 'error' ? 6000 : 3500)
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
const EMPTY: Toast[] = []

export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => toasts, () => EMPTY)
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 top-4 z-50 flex flex-col items-center gap-2 md:inset-x-auto md:right-6 md:top-6 md:items-end">
      {list.map((t) => (
        <div
          key={t.id}
          role={t.kind === 'error' ? 'alert' : 'status'}
          className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm shadow-lg animate-in fade-in slide-in-from-top-2"
        >
          {t.kind === 'success'
            ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
            : <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden />}
          <p className="flex-1 text-neutral-800">{t.message}</p>
          <button type="button" aria-label="Đóng" onClick={() => dismiss(t.id)} className="-m-1 rounded p-1 text-neutral-400 hover:text-neutral-700">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ))}
    </div>
  )
}
