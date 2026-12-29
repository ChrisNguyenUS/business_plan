'use client'

import { useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { readPushState, resyncPush } from '@/lib/push/client'
import type { PushState } from '@/lib/push/state'
import { SHOW_CHAT_EVENT, tappedHere } from '@/lib/push/tap'
import { PushDialog } from './PushDialog'

type Ctx = { state: PushState | null; open: () => void }
const PushContext = createContext<Ctx | null>(null)
/** null when notifications are not set up on this deployment. */
export const usePush = () => useContext(PushContext)

const read = (): Promise<PushState> => readPushState().catch(() => 'unsupported')

/** One state for both bells (sidebar and phone header). `publicKey` missing = feature off. */
export function PushProvider({ publicKey, children }: { publicKey: string | undefined; children: React.ReactNode }) {
  const [state, setState] = useState<PushState | null>(null)
  const [shown, setShown] = useState(false)
  const router = useRouter()
  /** Whether the server has this device: null until the resync answers or "Bật" succeeds. */
  const saved = useRef<boolean | null>(null)

  const refresh = useCallback(async () => {
    const now = await read()
    setState(saved.current === false && now === 'on' ? 'off' : now)
  }, [])
  const onEnabled = useCallback(() => { saved.current = true }, [])

  useEffect(() => {
    if (!publicKey) return
    // What the phone says first, so the bell and dialog never wait for the server.
    void (async () => {
      await refresh()
      const known = await resyncPush(publicKey)
      saved.current ??= known // a "Bật" that succeeded meanwhile is newer
      await refresh()
    })()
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
      <PushDialog open={shown} onOpenChange={setShown} state={state} publicKey={publicKey} refresh={refresh} onEnabled={onEnabled} />
    </PushContext.Provider>
  )
}
