// Manna CRM service worker: push notifications only. It stores nothing and never
// answers a page request, so no customer data stays on the phone.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

/** Only a path inside the CRM. */
function safePath(url) {
  try {
    const u = new URL(typeof url === 'string' ? url : '/today', self.location.origin)
    return u.origin === self.location.origin ? u.pathname + u.search : '/today'
  } catch {
    return '/today'
  }
}

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    // Unreadable: still show something, a phone stops push for apps that stay silent.
  }
  const tag = typeof data.tag === 'string' ? data.tag : 'crm'
  event.waitUntil(
    self.registration.showNotification(typeof data.title === 'string' ? data.title : 'Manna CRM', {
      body: typeof data.body === 'string' ? data.body : 'Có việc mới trong CRM',
      icon: '/icon-192.png',
      tag,
      renotify: true, // a newer event for the same customer replaces the old one and still rings
      data: { url: safePath(data.url) },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = safePath(event.notification.data && event.notification.data.url)
  event.waitUntil(open(path))
})

// Focus a window already on that page; otherwise open one. Never redirects a window that
// shows something else: a half-written note in it would be lost.
async function open(path) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const same = windows.find((w) => safePath(w.url).split('?')[0] === path.split('?')[0])
  if (same) {
    try {
      await same.focus()
      return same.postMessage('crm-refresh') // new data, without losing what is being typed
    } catch {
      // fall through and open a window
    }
  }
  return self.clients.openWindow(path)
}
