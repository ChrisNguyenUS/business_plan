'use client'

import { useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { readPushState, resyncPush } from '@/lib/push/client'
import type { PushState } from '@/lib/push/state'
import { SHOW_CHAT_EVENT, tappedHere } from '@/lib/push/tap'
import { PushDialog } from './PushDialog'

type Ctx = { state: PushState | null; open: () => void }
const PushContext = createContext<Ctx | null>(null)
/** null when notifications are not set up on this deployment. */
export const usePush = () => useContext(PushContext)

/** One state for both bells (sidebar and phone header). `publicKey` missing = feature off. */
export function PushProvider({ publicKey, children }: { publicKey: string | undefined; children: React.ReactNode }) {
  const [state, setState] = useState<PushState | null>(null)
  const [shown, setShown] = useState(false)
  const router = useRouter()

  const refresh = useCallback(async () => {
    try {
      setState(await readPushState())
    } catch {
      setState('unsupported')
    }
  }, [])

  useEffect(() => {
    if (!publicKey) return
    let live = true
    resyncPush(publicKey)
      .catch(() => undefined) // offline or refused: the next open tries again
      .then(() => { if (live) void refresh() })
    return () => { live = false }
  }, [publicKey, refresh])

  // A tapped notification: sw.js asks whether this window shows that page. Yes = fresh data, nothing typed is lost.
  useEffect(() => {
    if (!publicKey || !('serviceWorker' in navigator)) return
    const onMessage = (e: MessageEvent) => {
      const hit = tappedHere(e.data, window.location.pathname)
      e.ports[0]?.postMessage(hit !== null)
      if (!hit) return
      if (hit.chat) window.dispatchEvent(new Event(SHOW_CHAT_EVENT))
      router.refresh()
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [publicKey, router])

  const value = useMemo(() => ({ state, open: () => setShown(true) }), [state])
  if (!publicKey) return children
  return (
    <PushContext.Provider value={value}>
      {children}
      <PushDialog open={shown} onOpenChange={setShown} state={state} publicKey={publicKey} refresh={refresh} />
    </PushContext.Provider>
  )
}
