import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getMe, getTeam } from '@/lib/crm/db'
import { ProspectForm } from '@/components/prospects/ProspectForm'
import { vi } from '@/i18n/vi'

export default async function NewProspectPage() {
  const client = await createClient()
  const [team, me] = await Promise.all([getTeam(client), getMe(client)])
  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-6">
      <header className="flex items-start gap-3">
        <Link
          href="/prospects"
          aria-label={vi.form.back}
          className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] border border-neutral-200 bg-white text-neutral-600 transition-colors hover:bg-neutral-50 hover:text-neutral-900"
        >
          <ArrowLeft className="size-4" aria-hidden />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{vi.form.newHeading}</h1>
          <p className="mt-1 text-sm text-neutral-500">{vi.form.newSubtitle}</p>
        </div>
      </header>
      <ProspectForm mode="new" team={team} meId={me?.id ?? null} isAdmin={me?.role === 'admin'} />
    </div>
  )
}
