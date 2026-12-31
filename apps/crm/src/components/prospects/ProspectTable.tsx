import { RowActions } from './RowActions'
import { StagePill } from './StagePill'
import { OwnerCell } from './OwnerCell'
import { CustomerCell } from './CustomerCell'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { LastContactCell } from './LastContactCell'
import { FollowUpChip } from '@/components/followup/FollowUpChip'
import { DataTable, cell } from '@/components/ui/data-table'
import type { FollowView } from '@/lib/followup/view'
import type { LastContact } from '@/lib/crm/last-contact'
import type { ListProspect } from '@/lib/crm/list'
import { isOpenStage } from '@/lib/crm/stages'
import { vi } from '@/i18n/vi'

export type ListRow = { p: ListProspect; view: FollowView; owner: string | null; last: LastContact }
export type ListSort = 'urgency' | 'oldest' | 'newest' | 'name' | 'created'

/** Present only while picking customers for a bulk change. */
export type RowSelection = { ids: ReadonlySet<string>; toggle: (id: string) => void; togglePage: () => void }

export function ProspectTable({ rows, footer, sort, onSort, selection }: { rows: ListRow[]; footer: React.ReactNode; sort: ListSort; onSort: (s: ListSort) => void; selection?: RowSelection }) {
  const picked = selection ? rows.filter((r) => selection.ids.has(r.p.id)).length : 0
  const oldest = sort === 'oldest'
  const newest = sort === 'newest'
  const byContact = oldest || newest
  return (
    <DataTable
      from="xl"
      footer={footer}
      columns={[
        ...(selection ? [{
          label: vi.bulk.selectPage, className: 'w-12',
          header: (
            <input
              type="checkbox"
              aria-label={vi.bulk.selectPage}
              checked={picked === rows.length}
              ref={(el) => { if (el) el.indeterminate = picked > 0 && picked < rows.length }}
              onChange={selection.togglePage}
              className="block size-[18px] cursor-pointer accent-brand-600"
            />
          ),
        }] : []),
        { label: vi.list.name, className: 'w-[19%]' },
        { label: vi.list.stageCol, className: 'w-[160px]' },
        { label: vi.list.sourceCol, className: 'w-[9%]' },
        {
          label: vi.lastContact.column,
          className: `w-[14%] ${byContact ? 'bg-brand-50/70' : ''}`,
          ariaSort: oldest ? 'ascending' : newest ? 'descending' : 'none',
          header: (
            <button
              type="button"
              onClick={() => onSort(newest ? 'oldest' : oldest ? 'urgency' : 'newest')}
              title={newest ? vi.lastContact.sort.newest : oldest ? vi.lastContact.sort.oldest : vi.lastContact.sortByThis}
              className={`-mx-1 inline-flex items-center gap-1 rounded px-1 font-medium hover:text-neutral-800 ${byContact ? 'text-brand-800' : ''}`}
            >
              {vi.lastContact.column}
              {newest ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className={`size-3.5 ${oldest ? '' : 'opacity-30'}`} aria-hidden />}
            </button>
          ),
        },
        { label: vi.list.followCol },
        { label: vi.list.owner, className: 'w-[11%]' },
        { label: vi.rowActions.actions, className: 'w-[152px] text-right' },
      ]}
    >
      {rows.map(({ p, view, owner, last }) => (
        <tr key={p.id} className={selection?.ids.has(p.id) ? 'bg-brand-50/60' : undefined}>
          {selection && (
            <td className={cell}>
              <input type="checkbox" aria-label={vi.bulk.selectOne(p.full_name)} checked={selection.ids.has(p.id)} onChange={() => selection.toggle(p.id)} className="block size-[18px] cursor-pointer accent-brand-600" />
            </td>
          )}
          <td className={cell}><CustomerCell id={p.id} name={p.full_name} phone={p.phone} calls={p.calls} /></td>
          <td className={cell}><StagePill stage={p.stage} /></td>
          <td className={`${cell} truncate text-neutral-700`}>{p.source ? vi.source[p.source] : <span className="text-neutral-400">—</span>}</td>
          <td className={cell}><LastContactCell last={last} closed={!isOpenStage(p.stage)} /></td>
          <td className={cell}><FollowUpChip view={view} /></td>
          <td className={cell}><OwnerCell name={owner} /></td>
          <td className={cell}><RowActions id={p.id} name={p.full_name} phone={p.phone} /></td>
        </tr>
      ))}
    </DataTable>
  )
}
