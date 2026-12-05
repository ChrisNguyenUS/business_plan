import type { PeekData } from '@/lib/peek/types'
import { CasePeek } from './CasePeek'
import { ClientPeek } from './ClientPeek'
import { Eb3Peek } from './Eb3Peek'
import { LeadPeek } from './LeadPeek'
import { PeekSheet } from './PeekSheet'
import { PeekUnavailable } from './PeekUnavailable'

/** What a list page renders when its address has a valid `peek`. */
export function PeekPanel({ data }: { data: PeekData | null }) {
  return (
    <PeekSheet>
      {data === null ? (
        <PeekUnavailable />
      ) : data.kind === 'client' ? (
        <ClientPeek data={data} />
      ) : data.kind === 'case' ? (
        <CasePeek data={data} />
      ) : data.kind === 'eb3' ? (
        <Eb3Peek data={data} />
      ) : (
        <LeadPeek data={data} />
      )}
    </PeekSheet>
  )
}
