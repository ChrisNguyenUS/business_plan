import type { LucideIcon } from 'lucide-react'
import { cn } from 'cn'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { RowCheckbox, SelectAllCheckbox } from '@/components/bulk/selection'

export interface DataColumn {
  key: string
  label: string
  icon: LucideIcon
  /** Extra classes for the header cell, e.g. a fixed width. */
  className?: string
}

/**
 * Display-only table in Twenty style: 32px rows, icon + label headers, thin
 * column rules. Each page renders its own rows with DataRow / DataCell.
 * Pass `selectable` (inside a SelectionProvider) for a checkbox column; sorting
 * and inline edit come later.
 */
export function DataTable({
  columns,
  children,
  footer,
  selectable,
}: {
  columns: DataColumn[]
  selectable?: boolean
  children: React.ReactNode
  footer?: React.ReactNode
}) {
  return (
    <div>
      <Table className="border-separate border-spacing-0">
        <TableHeader className="[&_tr]:border-0">
          <TableRow className="hover:bg-transparent">
            {selectable && (
              <TableHead className="h-8 w-8 border-r border-b border-line-light px-2">
                <SelectAllCheckbox />
              </TableHead>
            )}
            {columns.map(({ key, label, icon: Icon, className }) => (
              <TableHead
                key={key}
                className={cn(
                  'h-8 border-r border-b border-line-light px-2 text-sm font-normal text-fg-secondary last:border-r-0',
                  className
                )}
              >
                <span className="flex items-center gap-1.5">
                  <Icon className="size-3.5 text-fg-tertiary" strokeWidth={1.6} aria-hidden />
                  {label}
                </span>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
      {footer && <div className="flex h-8 items-center px-3 text-xs text-fg-tertiary">{footer}</div>}
    </div>
  )
}

export function DataRow({ className, ...props }: React.ComponentProps<typeof TableRow>) {
  return (
    <TableRow
      className={cn(
        'border-0 hover:bg-hover [&:has([data-slot=checkbox][data-state=checked])]:bg-muted',
        className
      )}
      {...props}
    />
  )
}

export function DataCell({
  className,
  children,
  title,
  ...props
}: React.ComponentProps<typeof TableCell>) {
  // max-width on a <td> does nothing in an auto-layout table, so the box that
  // truncates is a block inside the cell; it carries the full text in title.
  return (
    <TableCell
      className={cn(
        'h-8 border-r border-b border-line-light px-2 py-0 text-sm text-fg last:border-r-0',
        className
      )}
      {...props}
    >
      <div className="max-w-72 truncate" title={title}>
        {children}
      </div>
    </TableCell>
  )
}

/** The checkbox cell of a selectable table; label names the row for screen readers. */
export function DataSelectCell({ id, label }: { id: string; label: string }) {
  return (
    <TableCell className="h-8 w-8 border-r border-b border-line-light px-2 py-0">
      <RowCheckbox id={id} label={label} />
    </TableCell>
  )
}
