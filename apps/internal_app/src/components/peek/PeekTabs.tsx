'use client'

import { useState } from 'react'
import { cn } from 'cn'
import { AiChat } from './AiChat'
import { useT } from '@/i18n/client'

type Tab = 'details' | 'ai'

/**
 * Details | AI. Without AI set up the panel is exactly as before. Both tabs stay
 * mounted so a conversation survives a peek at the details. The bar sits at the
 * bottom so it never competes with the sticky record header.
 */
export function PeekTabs({ aiEnabled, peek, children }: { aiEnabled: boolean; peek: string; children: React.ReactNode }) {
  const t = useT().peek
  const [tab, setTab] = useState<Tab>('details')
  if (!aiEnabled) return <>{children}</>

  return (
    <>
      <div hidden={tab !== 'details'}>{children}</div>
      <div hidden={tab !== 'ai'}>
        <AiChat peek={peek} />
      </div>
      <div role="tablist" aria-label={t.panel} className="sticky bottom-0 mt-auto flex gap-1 border-t border-line bg-popover px-3 py-2">
        {(['details', 'ai'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              'rounded-md px-3 py-1 text-sm font-medium',
              tab === k ? 'bg-muted text-fg' : 'text-fg-tertiary hover:text-fg'
            )}
          >
            {k === 'details' ? t.details : t.ai}
          </button>
        ))}
      </div>
    </>
  )
}
