'use client'

import { ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { Chip } from '@/components/ui/chip'
import { useLang, useT } from '@/i18n/client'
import { formatDate, toAppDate } from '@/i18n/format'

/** Represents one USCIS status change scraped daily by the backend bot */
export interface DailyUscisAlert {
  receiptNumber: string
  clientName: string
  previousStatus: string
  currentStatus: string
  /** ISO date string from scraper */
  updatedAt: string
}

interface RfeCase {
  id: string
  status: string
  created_at: string
  primary_client: { first_name: string; last_name: string; id: string } | null
}

interface Props {
  rfeCases: RfeCase[]
  /** Daily status changes from backend USCIS scraper bot — populate from /api/uscis/daily-alerts */
  dailyAlerts: DailyUscisAlert[]
}

export default function UscisStatusAlertsPanel({ rfeCases, dailyAlerts }: Props) {
  const t = useT().dashboard.uscis
  const lang = useLang()
  return (
    <div className="bg-background rounded-lg p-5 border border-line">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-sm font-medium text-fg">{t.title}</h3>
        {rfeCases.length > 0 && (
          <Chip tone="red" solid>
            {t.newBadge(rfeCases.length)}
          </Chip>
        )}
      </div>

      {/* Daily bot status changes — populated by backend USCIS scraper */}
      {dailyAlerts.length > 0 && (
        <div className="mb-6">
          <p className="text-xs text-fg-tertiary mb-3">
            {t.todayChanges}
          </p>
          <div className="space-y-3">
            {dailyAlerts.map((alert) => (
              <div
                key={alert.receiptNumber}
                className="p-3 rounded-lg bg-surface-secondary border border-line"
              >
                <div className="flex justify-between items-start">
                  <p className="text-xs font-medium text-fg">{alert.clientName}</p>
                  <p className="text-xs text-fg-tertiary">{alert.receiptNumber}</p>
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px]">
                  <span className="text-fg-tertiary">{alert.previousStatus}</span>
                  <ArrowRight className="size-3 text-fg-tertiary" aria-hidden />
                  <span className="font-medium text-primary">{alert.currentStatus}</span>
                </div>
                <p className="text-xs text-fg-tertiary mt-1">
                  {formatDate(toAppDate(alert.updatedAt), lang)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Urgent cases from DB (RFE, denied, interview scheduled) */}
      <div className="space-y-4">
        {rfeCases.length === 0 ? (
          <div className="p-4 text-center text-sm text-fg-secondary bg-surface-secondary rounded-lg">
            {t.none}
          </div>
        ) : (
          rfeCases.map((c) => (
            <Link
              key={c.id}
              href={`/cases/${c.id}`}
              className="flex gap-4 group cursor-pointer hover:bg-surface-secondary p-2 -m-2 rounded-lg transition-all relative"
            >
              <div
                className={`absolute left-0 top-2 bottom-2 w-1 rounded-full ${
                  c.status === 'rfe_issued' ? 'bg-destructive' : 'bg-amber-500'
                }`}
              />
              <div className="flex-grow pl-3">
                <p className="text-xs text-fg-tertiary">{t.id(c.id.split('-')[0])}</p>
                <p className="text-sm font-medium text-fg">
                  {c.status === 'rfe_issued' ? t.rfe : t.statusUpdate}
                </p>
                <p className="text-xs text-fg-tertiary mt-1 whitespace-nowrap overflow-hidden text-ellipsis">
                  {formatDate(toAppDate(c.created_at), lang)} •{' '}
                  {c.primary_client?.first_name} {c.primary_client?.last_name}
                </p>
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  )
}
