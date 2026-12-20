// apps/crm/src/components/ui/data-table.tsx
// Table frame shared by Today and the customer list: same header, row height and padding.
// No overflow clipping, so row tooltips can show above the table edge.

export const cell = 'px-4 py-3 align-middle'

/** `from`: the width where the table replaces the cards (default md; the customer list and Today wait for xl: with the sidebar their columns need the room). */
export function DataTable({ columns, children, footer, from = 'md' }: { from?: 'md' | 'lg' | 'xl'; columns: { label: string; className?: string; hidden?: boolean; header?: React.ReactNode; ariaSort?: 'ascending' | 'descending' | 'none' }[]; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className={`hidden rounded-xl border border-neutral-200 bg-white shadow-[0_1px_2px_rgb(0_0_0/0.03)] ${from === 'xl' ? 'xl:block' : from === 'lg' ? 'lg:block' : 'md:block'}`}>
      <table className="w-full table-fixed text-sm">
        <thead className="text-left text-xs font-medium text-neutral-500">
          <tr className="border-b border-neutral-200 bg-neutral-50/80">
            {columns.map((c, i) => (
              <th
                key={i}
                scope="col"
                aria-sort={c.ariaSort}
                className={`px-4 py-3 font-medium first:rounded-tl-xl last:rounded-tr-xl ${c.className ?? ''}`}
              >
                {c.header ?? (c.hidden ? <span className="sr-only">{c.label}</span> : c.label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:h-16 [&>tr]:border-b [&>tr]:border-neutral-100 [&>tr:last-child]:border-0 [&>tr:hover]:bg-neutral-50/70">{children}</tbody>
      </table>
      {footer && <div className="border-t border-neutral-100 px-4 py-3">{footer}</div>}
    </div>
  )
}
