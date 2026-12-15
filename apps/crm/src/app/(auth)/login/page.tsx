'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Diamond } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { vi } from '@/i18n/vi'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const notCrm = searchParams.get('error') === 'not_crm'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)
    if (error) {
      setError(vi.login.failed)
      return
    }
    router.replace('/today')
    router.refresh()
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex items-center gap-2">
        <Diamond className="size-7 fill-violet-600 text-violet-600" aria-hidden />
        <div className="leading-tight">
          <p className="font-semibold text-neutral-900">{vi.appName}</p>
          <p className="text-xs text-neutral-500">{vi.nav.tagline}</p>
        </div>
      </div>
      <h1 className="text-2xl font-semibold">{vi.login.title}</h1>
      {notCrm && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{vi.login.notCrm}</p>}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-medium">
          {vi.login.email}
          <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="min-h-11" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          {vi.login.password}
          <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="min-h-11" />
        </label>
        {error && <p className="text-sm font-medium text-red-600">{error}</p>}
        <Button type="submit" disabled={loading} className="min-h-11 bg-violet-600 text-white hover:bg-violet-700">{vi.login.submit}</Button>
      </form>
    </main>
  )
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}
