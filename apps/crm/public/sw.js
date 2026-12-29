// Manna CRM service worker: push notifications only. It stores nothing and never
// answers a page request, so no customer data stays on the phone.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

/** Only a path inside the CRM. */
function safePath(url) {
  try {
    const u = new URL(typeof url === 'string' ? url : '/today', self.location.origin)
    // A path starting with // would be read as another site's address.
    const inside = u.origin === self.location.origin && !u.pathname.startsWith('//')
    return inside ? u.pathname + u.search : '/today'
  } catch {
    return '/today'
  }
}

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = (event.data && event.data.json()) || {}
  } catch {
    // Unreadable: still show something, a phone stops push for apps that stay silent.
  }
  const tag = typeof data.tag === 'string' && data.tag ? data.tag : 'crm' // renotify rejects ''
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

// Asks a window whether it shows this path. Its `url` is only the address it was first
// loaded with, so the page has to answer. A page that says yes refreshes itself.
function ask(w, path) {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    const done = (yes) => {
      clearTimeout(timer)
      port1.close()
      resolve(yes)
    }
    const timer = setTimeout(done, 500, false)
    port1.onmessage = (event) => done(event.data === true)
    try {
      w.postMessage({ type: 'crm-open', path }, [port2])
    } catch {
      done(false)
    }
  })
}

/** The first window to say yes, or null once all have said no. */
function findShowing(windows, path) {
  return new Promise((resolve) => {
    let waiting = windows.length
    if (!waiting) resolve(null)
    for (const w of windows) {
      ask(w, path).then((yes) => {
        waiting -= 1
        if (yes) resolve(w)
        else if (!waiting) resolve(null)
      })
    }
  })
}

// Focus a window already on that page; otherwise open one. Never redirects a window that
// shows something else: a half-written note in it would be lost.
async function open(path) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const same = await findShowing(windows, path)
  if (same) {
    try {
      return await same.focus()
    } catch {
      // fall through and open a window
    }
  }
  return self.clients.openWindow(path)
}
