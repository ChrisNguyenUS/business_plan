'use client'

import Link from 'next/link'
import { useLang, useT } from '@/i18n/client'
import type { Lang } from '@/i18n/lang'
import type { InboxRow } from '@/lib/eb3/messages-db'

const texasTime = (iso: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

export function Eb3MessageInbox({ rows }: { rows: InboxRow[] }) {
  const t = useT().eb3.inbox
  const lang = useLang()
  if (rows.length === 0) {
    return <p className="rounded-lg border border-line bg-background px-4 py-6 text-sm text-fg-tertiary">{t.empty}</p>
  }
  return (
    <ul aria-label={t.listLabel} className="divide-y divide-line-light rounded-lg border border-line bg-background">
      {rows.map((r) => (
        <li key={r.key}>
          <Link href={r.href} prefetch={false} className="block space-y-0.5 px-4 py-3 hover:bg-canvas">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium text-fg">{r.clientName}</span>
              <span className="shrink-0 text-xs text-fg-tertiary">{texasTime(r.lastAt, lang)}</span>
            </div>
            <p className="text-xs font-medium text-primary">{r.label} · {t.newCount(r.unread)}</p>
            <p className="truncate text-sm text-fg-secondary">{r.preview}</p>
          </Link>
        </li>
      ))}
    </ul>
  )
}
