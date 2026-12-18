import { notFound } from 'next/navigation'
import { UserCog } from 'lucide-react'
import { getTeamMembers } from '@/lib/team/db'
import { isCurrentUserAdmin } from '@/lib/auth/is-admin'
import { PageHeader } from '@/components/layout/PageHeader'
import { CreateAccountButton } from '@/components/team/CreateAccountButton'
import { TeamRowActions } from '@/components/team/TeamRowActions'
import { Chip } from '@/components/ui/chip'
import type { ChipTone } from '@/lib/ui/chip-tones'
import { isTeamRole, type ListedRole } from '@/lib/team/accounts'
import { getLang, getT } from '@/i18n/server'
import { formatDateShort, toAppDate } from '@/i18n/format'

export const dynamic = 'force-dynamic'

const ROLE_TONE: Record<ListedRole, ChipTone> = { admin: 'purple', staff: 'teal', sales: 'amber' }

export default async function TeamPage() {
  if (!(await isCurrentUserAdmin())) notFound()
  const [members, t, lang] = await Promise.all([getTeamMembers(), getT(), getLang()])
  return (
    <>
      <PageHeader icon={UserCog} title={t.nav.team} navLabel={t.shell.breadcrumb} actions={<CreateAccountButton />} />
      <p className="mb-4 text-sm text-fg-secondary">{t.team.hint}</p>
      <div className="overflow-x-auto rounded-lg border border-line bg-background">
        <table className="w-full text-left text-sm text-fg">
          <thead className="border-b border-line text-xs text-fg-tertiary">
            <tr>
              <th className="px-3 py-2 font-normal">{t.team.colName}</th>
              <th className="px-3 py-2 font-normal">{t.team.colEmail}</th>
              <th className="px-3 py-2 font-normal">{t.team.colRole}</th>
              <th className="px-3 py-2 font-normal">{t.team.colStatus}</th>
              <th className="px-3 py-2 font-normal">{t.team.colCreated}</th>
              <th className="px-3 py-2 font-normal">
                <span className="sr-only">{t.common.edit}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {members.map((m) => (
              <tr key={m.id} className={m.locked ? 'text-fg-tertiary' : undefined}>
                <td className="px-3 py-2">{m.fullName ?? '—'}</td>
                <td className="px-3 py-2 text-fg-secondary">{m.email ?? '—'}</td>
                <td className="px-3 py-2">
                  <Chip tone={ROLE_TONE[m.role]}>{t.team.roles[m.role]}</Chip>
                </td>
                <td className="px-3 py-2">
                  {m.locked === null ? (
                    <span className="text-fg-tertiary">{t.team.statusUnknown}</span>
                  ) : (
                    <Chip tone={m.locked ? 'red' : 'green'} dot>
                      {m.locked ? t.team.lockedChip : t.team.active}
                    </Chip>
                  )}
                </td>
                <td className="px-3 py-2 text-fg-secondary tabular-nums">
                  {m.createdAt ? formatDateShort(toAppDate(m.createdAt), lang) : '—'}
                </td>
                <td className="px-3 py-1">
                  {isTeamRole(m.role) && (
                    <TeamRowActions id={m.id} name={m.fullName ?? m.email ?? '—'} locked={m.locked} />
                  )}
                </td>
              </tr>
            ))}
            {members.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-fg-tertiary">
                  {t.team.empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
