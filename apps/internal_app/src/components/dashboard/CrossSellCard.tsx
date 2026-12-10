'use client'

import { Check, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { useState } from 'react'
import Link from 'next/link'
import { createCrossSellJob, type CrossSellOpportunity } from '@/actions/crossSell'
import { useT } from '@/i18n/client'
import type { ServiceTag } from '@/types'

export default function CrossSellCard({
  opportunities,
}: {
  opportunities: CrossSellOpportunity[]
}) {
  const t = useT().dashboard.cross
  return (
    <div className="bg-background rounded-lg p-5 border border-line">
      <div className="flex items-center gap-2 mb-4">
        <Sparkles className="size-4 text-brand" aria-hidden />
        <h3 className="text-sm font-medium text-fg">{t.title}</h3>
      </div>

      <div className="space-y-3">
        {opportunities.length === 0 ? (
          <div className="p-4 text-center text-sm text-fg-secondary bg-surface-secondary rounded-lg">
            {t.none}
          </div>
        ) : (
          opportunities.map((opp) => (
            <OpportunityItem key={`${opp.caseId}-${opp.clientId}`} opportunity={opp} />
          ))
        )}
      </div>
    </div>
  )
}

function OpportunityItem({ opportunity }: { opportunity: CrossSellOpportunity }) {
  const t = useT().dashboard.cross
  const trigger = t.triggers[opportunity.trigger] ?? opportunity.triggerLabel
  const serviceLabel = (s: { type: string; label: string }) => t.services[s.type] ?? s.label
  const [sentServices, setSentServices] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState<string | null>(null)

  async function handleSendOffer(serviceType: ServiceTag) {
    setLoading(serviceType)
    try {
      await createCrossSellJob(opportunity.clientId, opportunity.caseId, serviceType)
      setSentServices((prev) => new Set(prev).add(serviceType))
    } catch {
      // Silently handle — user sees button stays unsent
    } finally {
      setLoading(null)
    }
  }

  return (
    <div className="p-3 rounded-lg border border-line">
      <div className="flex justify-between items-start">
        <div>
          <p className="text-sm font-medium text-fg">{opportunity.clientName}</p>
          <p className="text-xs text-fg-secondary">
            {opportunity.formTypes.join(', ')} — {trigger}
          </p>
        </div>
        <Chip tone="teal">{trigger}</Chip>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <span className="text-xs text-fg-tertiary">{t.suggest}</span>
        <div className="flex gap-1.5 flex-wrap">
          {opportunity.suggestedServices.map((s) => (
            <Chip key={s.type}>{serviceLabel(s)}</Chip>
          ))}
        </div>
      </div>

      <div className="mt-3 flex gap-2">
        {opportunity.suggestedServices.map((s) =>
          sentServices.has(s.type) ? (
            <span
              key={s.type}
              className="flex-1 inline-flex h-7 items-center justify-center gap-1 text-xs font-medium text-green-700 bg-green-50 rounded-md"
            >
              <Check className="size-3.5" aria-hidden />
              {t.jobCreated}
            </span>
          ) : (
            <Button
              key={s.type}
              size="sm"
              className="flex-1"
              onClick={() => handleSendOffer(s.type)}
              disabled={loading !== null}
            >
              {loading === s.type ? t.creating : t.send(serviceLabel(s))}
            </Button>
          )
        )}
        <Button asChild variant="outline" size="sm">
          <Link href={`/clients/${opportunity.clientId}`}>{t.profile}</Link>
        </Button>
      </div>
    </div>
  )
}
