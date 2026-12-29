'use client'

import { useState } from 'react'
import { disablePushForSignOut } from '@/lib/push/client'
import { vi } from '@/i18n/vi'

/** Stops this phone's notifications first, while the user is still signed in. Without JavaScript it is a plain form. */
export function SignOutForm({ className }: { className?: string }) {
  const [busy, setBusy] = useState(false)
  return (
    <form
      action="/api/auth/signout"
      method="POST"
      onSubmit={async (e) => {
        e.preventDefault()
        const form = e.currentTarget
        setBusy(true)
        await disablePushForSignOut()
        form.submit()
      }}
    >
      <button type="submit" disabled={busy} className={className}>{vi.nav.signOut}</button>
    </form>
  )
}
