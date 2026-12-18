import { RowActions } from './RowActions'
import { StagePill } from './StagePill'
import { OwnerCell } from './OwnerCell'
import { CustomerCell } from './CustomerCell'
import { FollowUpChip } from '@/components/followup/FollowUpChip'
import { DataTable, cell } from '@/components/ui/data-table'
import type { FollowView } from '@/lib/followup/view'
import type { ListProspect } from '@/lib/crm/list'
import { vi } from '@/i18n/vi'

export type ListRow = { p: ListProspect; view: FollowView; owner: string | null }

export function ProspectTable({ rows, footer }: { rows: ListRow[]; footer: React.ReactNode }) {
  return (
    <DataTable
      footer={footer}
      columns={[
        { label: vi.list.name, className: 'w-[26%]' },
        { label: vi.list.stageCol, className: 'w-[15%]' },
        { label: vi.list.sourceCol, className: 'w-[12%]' },
        { label: vi.list.followCol },
        { label: vi.list.owner, className: 'w-[16%]' },
        { label: vi.rowActions.actions, className: 'w-[152px] text-right' },
      ]}
    >
      {rows.map(({ p, view, owner }) => (
        <tr key={p.id}>
          <td className={cell}><CustomerCell id={p.id} name={p.full_name} phone={p.phone} /></td>
          <td className={cell}><StagePill stage={p.stage} /></td>
          <td className={`${cell} truncate text-neutral-700`}>{p.source ? vi.source[p.source] : <span className="text-neutral-400">—</span>}</td>
          <td className={cell}><FollowUpChip view={view} /></td>
          <td className={cell}><OwnerCell name={owner} /></td>
          <td className={cell}><RowActions id={p.id} name={p.full_name} phone={p.phone} /></td>
        </tr>
      ))}
    </DataTable>
  )
}
