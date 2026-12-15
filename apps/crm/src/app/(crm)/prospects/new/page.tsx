import { createClient } from '@/lib/supabase/server'
import { getMe, getTeam } from '@/lib/crm/db'
import { ProspectForm } from '@/components/prospects/ProspectForm'
import { vi } from '@/i18n/vi'

export default async function NewProspectPage() {
  const client = await createClient()
  const [team, me] = await Promise.all([getTeam(client), getMe(client)])
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 md:mx-0">
      <h1 className="text-2xl font-semibold text-neutral-900">{vi.form.newTitle}</h1>
      <ProspectForm mode="new" team={team} meId={me?.id ?? null} isAdmin={me?.role === 'admin'} />
    </div>
  )
}
