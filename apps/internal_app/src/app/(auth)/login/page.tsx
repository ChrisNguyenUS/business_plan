'use client'

import { Button } from '@/components/ui/button'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import { Suspense, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter, useSearchParams } from 'next/navigation'
import { useT } from '@/i18n/client'

function LoginForm() {
  const t = useT().login
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  const isClientRedirect = searchParams.get('error') === 'client_redirect'
  const isSalesRedirect = searchParams.get('error') === 'sales_redirect'
  const supabase = createClient()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)

    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    router.push('/dashboard')
    router.refresh()
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4 bg-canvas">
      <main className="w-full max-w-[420px]">
        {/* Login Card */}
        <div className="bg-background rounded-lg border border-line p-8 flex flex-col items-center">
          {/* Logo Area */}
          <div className="mb-8 text-center">
            <div className="flex items-center justify-center mb-4">
              <div className="relative w-14 h-14 flex items-center justify-center">
                <div
                  className="w-14 h-14 rounded-lg flex items-center justify-center text-white text-2xl font-semibold bg-primary"
                >
                  M
                </div>
                <div className="absolute -bottom-1 -right-1 bg-background rounded-full p-0.5">
                  <div className="w-3 h-3 rounded-full bg-brand" />
                </div>
              </div>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-fg mb-0.5">
              MANNA
            </h1>
            <p
              className="text-xs font-medium tracking-[0.2em] text-brand"
            >
              ONE SOLUTION
            </p>
          </div>

          {/* Welcome Text */}
          <div className="w-full mb-6">
            <h2 className="text-lg font-semibold text-fg mb-1">
              {t.welcome}
            </h2>
            <p className="text-sm text-fg-secondary">
              {t.subtitle}
            </p>
          </div>

          {/* Client redirect banner */}
          {isClientRedirect && (
            <div className="w-full mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-sm text-amber-700 font-medium">
                {t.clientPrefix}{' '}
                <a
                  href="https://mannaos.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-medium"
                >
                  mannaos.com
                </a>
                .
              </p>
            </div>
          )}

          {isSalesRedirect && (
            <div className="w-full mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-sm text-amber-700 font-medium">
                {t.salesPrefix}{' '}
                <a href="https://crm.mannaos.com" className="underline font-medium">
                  crm.mannaos.com
                </a>
                .
              </p>
            </div>
          )}

          {/* Error message */}
          {error && (
            <div className="w-full mb-4 p-3 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-sm text-red-600 font-medium">{error}</p>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="w-full space-y-4">
            {/* Email */}
            <div className="space-y-1.5">
              <label
                className="text-xs font-medium text-fg-secondary"
                htmlFor="email"
              >
                {t.email}
              </label>
              <input
                id="email"
                type="email"
                name="email"
                placeholder="you@mannaonesolution.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="h-9 w-full rounded-md border border-line bg-background px-2.5 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
              />
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label
                  className="text-xs font-medium text-fg-secondary"
                  htmlFor="password"
                >
                  {t.password}
                </label>
              </div>
              <input
                id="password"
                type="password"
                name="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="h-9 w-full rounded-md border border-line bg-background px-2.5 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
              />
            </div>

            {/* Submit */}
            <div className="pt-2">
              <Button type="submit" size="lg" disabled={loading} className="group w-full">
                {loading ? (
                  <>
                    <svg
                      className="animate-spin h-4 w-4"
                      fill="none"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                      />
                    </svg>
                    <span>{t.signingIn}</span>
                  </>
                ) : (
                  <>
                    <span>{t.signIn}</span>
                    <ArrowRight className="size-4 group-hover:translate-x-0.5 transition-transform" aria-hidden />
                  </>
                )}
              </Button>
            </div>
          </form>

          {/* Security notice */}
          <div className="mt-6 pt-6 border-t border-line w-full">
            <div className="flex items-center gap-3 p-3 bg-surface-secondary rounded-lg">
              <ShieldCheck className="size-4 text-brand" aria-hidden />
              <p className="text-xs text-fg-secondary leading-relaxed">
                {t.notice}
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="mt-8 text-center space-y-1">
          <p className="text-xs text-fg-tertiary">
            {t.tagline}
          </p>
          <p className="text-xs text-fg-light">
            Houston, TX
          </p>
        </footer>
      </main>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}
