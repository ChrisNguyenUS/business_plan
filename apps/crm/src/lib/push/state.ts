// apps/crm/src/lib/push/state.ts
// What this device can do about notifications. Pure, so every phone case is testable.
export type PushState = 'install' | 'unsupported' | 'blocked' | 'off' | 'on'
export type PushEnv = {
  /** serviceWorker, PushManager and Notification all exist. */
  supported: boolean
  ios: boolean
  /** Opened from the Home Screen icon, not a browser tab. */
  standalone: boolean
  permission: NotificationPermission
  subscribed: boolean
}

export function pushState(e: PushEnv): PushState {
  // iPhone gives push only to a Home Screen app; in a Safari tab the APIs may be missing altogether.
  if (e.ios && !e.standalone) return 'install'
  if (!e.supported) return 'unsupported'
  if (e.permission === 'denied') return 'blocked'
  return e.permission === 'granted' && e.subscribed ? 'on' : 'off'
}

/** iPadOS says it is a Mac; a Mac has no touch screen. */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
}
