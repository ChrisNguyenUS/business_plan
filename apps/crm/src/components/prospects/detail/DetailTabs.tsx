// apps/crm/src/components/prospects/detail/DetailTabs.tsx
'use client'

import { useEffect, useState } from 'react'
import { vi } from '@/i18n/vi'
import { SHOW_CHAT_EVENT } from '@/lib/push/tap'

type Tab = 'info' | 'pipeline' | 'activity' | 'messages'
const TABS: Tab[] = ['info', 'pipeline', 'activity', 'messages']

/**
 * Desktop (md+): two columns, info left; pipeline + activity right.
 * Phone: one tab at a time (Thông tin / Pipeline / Hoạt động / Tin nhắn), nothing re-mounts
 * when switching, so an open edit keeps its draft.
 */
export function DetailTabs({ info, pipeline, activity, messages, initial = 'info' }: { info: React.ReactNode; pipeline: React.ReactNode; activity: React.ReactNode; messages: React.ReactNode; initial?: Tab }) {
  const [tab, setTab] = useState<Tab>(initial)
  // A chat notification tapped while this customer is already open (PushProvider).
  useEffect(() => {
    const show = () => setTab('messages')
    window.addEventListener(SHOW_CHAT_EVENT, show)
    return () => window.removeEventListener(SHOW_CHAT_EVENT, show)
  }, [])
  const shown = (t: Tab) => (tab === t ? 'flex' : 'hidden md:flex')
  return (
    <>
      <div role="tablist" aria-label={vi.inline.tabs.info} className="sticky top-0 z-10 -mx-4 flex border-b border-neutral-200 bg-white px-4 md:hidden">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`min-h-11 flex-1 border-b-2 text-sm font-medium ${tab === t ? 'border-brand-600 text-brand-700' : 'border-transparent text-neutral-500'}`}
          >
            {vi.inline.tabs[t]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
        <div className={`${shown('info')} min-w-0 flex-col gap-4`}>{info}</div>
        <div className="flex min-w-0 flex-col gap-4">
          <div className={`${shown('pipeline')} flex-col gap-4`}>{pipeline}</div>
          <div className={`${shown('activity')} flex-col gap-4 md:rounded-xl md:border md:border-neutral-200 md:bg-white md:p-4`}>{activity}</div>
          <div className={`${shown('messages')} flex-col gap-4`}>{messages}</div>
        </div>
      </div>
    </>
  )
}
