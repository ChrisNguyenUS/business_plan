import { isAiConfigured } from '@/lib/ai/openrouter'
import { formatPeek } from '@/lib/peek/param'
import type { PeekData } from '@/lib/peek/types'
import { CasePeek } from './CasePeek'
import { ClientPeek } from './ClientPeek'
import { Eb3Peek } from './Eb3Peek'
import { LeadPeek } from './LeadPeek'
import { PeekSheet } from './PeekSheet'
import { PeekTabs } from './PeekTabs'
import { PeekUnavailable } from './PeekUnavailable'

/** What a list page renders when its address has a valid `peek`. */
export function PeekPanel({ data }: { data: PeekData | null }) {
  return (
    <PeekSheet>
      {data === null ? (
        <PeekUnavailable />
      ) : (
        <PeekTabs key={formatPeek({ kind: data.kind, id: data.id })} aiEnabled={isAiConfigured()} peek={formatPeek({ kind: data.kind, id: data.id })}>
          {data.kind === 'client' ? (
            <ClientPeek data={data} />
          ) : data.kind === 'case' ? (
            <CasePeek data={data} />
          ) : data.kind === 'eb3' ? (
            <Eb3Peek data={data} />
          ) : (
            <LeadPeek data={data} />
          )}
        </PeekTabs>
      )}
    </PeekSheet>
  )
}
