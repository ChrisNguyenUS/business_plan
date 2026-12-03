'use client'

import CaseStatusChip from '@/components/cases/CaseStatusChip'
import { useRouter } from 'next/navigation'
import { timeAgo } from '@/lib/utils'

interface CaseRow {
  id: string
  status: string
  created_at: string
  primary_client: { first_name: string; last_name: string; id: string } | null
  case_forms: { form_type: string }[]
}

export default function RecentCasesTable({ cases }: { cases: CaseRow[] }) {
  const router = useRouter()

  return (
    <table className="w-full text-left">
      <thead className="border-b border-line">
        <tr>
          <th className="px-4 py-2 text-xs font-normal text-fg-tertiary">Client Name</th>
          <th className="px-4 py-2 text-xs font-normal text-fg-tertiary">Forms</th>
          <th className="px-4 py-2 text-xs font-normal text-fg-tertiary">Status</th>
          <th className="px-4 py-2 text-xs font-normal text-fg-tertiary">Last Updated</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line-light">
        {cases.map((c) => {
          const initials = `${c.primary_client?.first_name?.[0] ?? ''}${c.primary_client?.last_name?.[0] ?? ''}`.toUpperCase()
          const formsDesc = c.case_forms.map((f) => f.form_type.toUpperCase()).join(', ') || 'N/A'

          return (
            <tr
              key={c.id}
              className="hover:bg-surface-secondary transition-colors cursor-pointer"
              onClick={() => router.push(`/cases/${c.id}`)}
            >
              <td className="px-4 py-2.5">
                <div className="flex items-center gap-3">
                  <div className="size-6 rounded-sm bg-surface-secondary flex items-center justify-center font-medium text-fg-secondary text-xs">{initials}</div>
                  <div>
                    <p className="text-sm font-medium text-fg">{c.primary_client?.first_name} {c.primary_client?.last_name}</p>
                    <p className="text-xs text-fg-tertiary truncate w-32">#{c.id.split('-')[0]}</p>
                  </div>
                </div>
              </td>
              <td className="px-4 py-2.5">
                <p className="text-xs text-fg-secondary">{formsDesc}</p>
              </td>
              <td className="px-4 py-2.5">
                <CaseStatusChip status={c.status} />
              </td>
              <td className="px-4 py-2.5">
                <p className="text-xs text-fg-secondary">{timeAgo(c.created_at)}</p>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
