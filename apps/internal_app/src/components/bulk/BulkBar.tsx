'use client'

import { useState, useTransition } from 'react'
import { unstable_rethrow, useRouter } from 'next/navigation'
import { ChevronDown, CircleDot, Download, Eye, EyeOff, Trash2, X } from 'lucide-react'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { bulkDelete, bulkRequestDeletion, bulkSetCaseStatus, bulkSetEb3Stage, bulkSetLeadHidden } from '@/actions/bulk'
import type { Result } from '@/lib/jobs/types'
import { describeOutcome, type BulkOutcome } from '@/lib/bulk/run'
import { csvFileName, toCsv } from '@/lib/bulk/csv'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'
import { useSelection } from './selection'

const FAILED = 'Could not finish. Refresh to see what changed.'

interface Report {
  message: string
  error: boolean
  skipped: { id: string; label: string; reason: string }[]
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** Sticky bar under a selectable table: what to do with the ticked rows. */
export function BulkBar({ rows, config }: { rows: readonly BulkRow[]; config: BulkConfig }) {
  const { selected, setAll, replace } = useSelection()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [report, setReport] = useState<Report | null>(null)
  const [dialog, setDialog] = useState<'delete' | 'request' | null>(null)

  const chosen = rows.filter((row) => selected.has(row.id))
  const ids = chosen.map((row) => row.id)
  const noun = ids.length === 1 ? config.noun[0] : config.noun[1]
  const { status, remove, hide } = config
  if (ids.length === 0 && !report) return null

  function run(verb: string, call: () => Promise<Result<BulkOutcome>>) {
    setReport(null)
    startTransition(async () => {
      try {
        const result = await call()
        if (!result.ok) {
          setReport({ message: result.error, error: true, skipped: [] })
          return
        }
        const labels = new Map(rows.map((row) => [row.id, row.label]))
        replace(result.value.skipped.map((skip) => skip.id))
        const summary = describeOutcome(verb, result.value)
        setReport({
          message: result.value.notice ? `${summary} · ${result.value.notice}` : summary,
          error: false,
          skipped: result.value.skipped.map((skip) => ({ ...skip, label: labels.get(skip.id) ?? skip.id })),
        })
        router.refresh()
      } catch (err) {
        unstable_rethrow(err)
        setReport({ message: FAILED, error: true, skipped: [] })
      }
    })
  }

  return (
    <div className="pointer-events-none sticky bottom-4 z-20 flex justify-center px-4">
      <div
        role="toolbar"
        aria-label="Bulk actions"
        className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-line bg-popover px-2 py-1 text-sm shadow-lg"
      >
        {ids.length > 0 && (
          <>
            <span className="px-1 font-medium tabular-nums">
              {pending ? `Working on ${ids.length} ${noun}…` : `${ids.length} selected`}
            </span>
            {status && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="xs" disabled={pending} aria-label={status.label}>
                    <CircleDot aria-hidden />
                    <span className="hidden sm:inline">{status.label}</span>
                    <ChevronDown aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="center">
                  {status.options.map((option) => (
                    <DropdownMenuItem
                      key={option.value}
                      onSelect={() =>
                        run('Updated', () =>
                          status.kind === 'case'
                            ? bulkSetCaseStatus(ids, option.value)
                            : bulkSetEb3Stage(ids, option.value)
                        )
                      }
                    >
                      {option.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {hide !== undefined && (
              <Button
                variant="ghost"
                size="xs"
                disabled={pending}
                aria-label={hide ? 'Hide' : 'Unhide'}
                onClick={() => run(hide ? 'Hidden' : 'Restored', () => bulkSetLeadHidden(ids, hide))}
              >
                {hide ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                <span className="hidden sm:inline">{hide ? 'Hide' : 'Unhide'}</span>
              </Button>
            )}
            {remove && (
              <Button
                variant="ghost"
                size="xs"
                disabled={pending}
                aria-label={remove.mode === 'delete' ? 'Delete' : 'Request deletion'}
                onClick={() => setDialog(remove.mode === 'delete' ? 'delete' : 'request')}
              >
                <Trash2 aria-hidden />
                <span className="hidden sm:inline">{remove.mode === 'delete' ? 'Delete' : 'Request deletion'}</span>
              </Button>
            )}
            <Button
              variant="ghost"
              size="xs"
              disabled={pending}
              aria-label="Export CSV"
              onClick={() =>
                download(csvFileName(config.page, new Date()), toCsv(config.csvColumns, chosen.map((row) => row.csv)))
              }
            >
              <Download aria-hidden />
              <span className="hidden sm:inline">Export CSV</span>
            </Button>
          </>
        )}
        {report && (
          <span
            role={report.error ? 'alert' : 'status'}
            className={cn('px-1 text-xs', report.error ? 'text-red-600' : 'text-fg-secondary')}
          >
            {report.message}
          </span>
        )}
        {report && report.skipped.length > 0 && (
          <details className="text-xs">
            <summary className="cursor-pointer text-fg-secondary">Why skipped</summary>
            <ul className="mt-1 max-h-40 space-y-0.5 overflow-auto">
              {report.skipped.map((skip) => (
                <li key={skip.id}>
                  {skip.label}: {skip.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Clear selection"
          onClick={() => {
            setAll(false)
            setReport(null)
          }}
        >
          <X aria-hidden />
        </Button>
      </div>

      {remove?.mode === 'delete' && (
        <Dialog open={dialog === 'delete'} onOpenChange={(open) => !open && setDialog(null)}>
          <DialogContent title={`Delete ${ids.length} ${noun}?`}>
            <p className="mb-3 text-fg-secondary">This can&apos;t be undone.</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => {
                  setDialog(null)
                  run('Deleted', () => bulkDelete(remove.kind, ids))
                }}
              >
                Delete
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {remove?.mode === 'request' && (
        <Dialog open={dialog === 'request'} onOpenChange={(open) => !open && setDialog(null)}>
          <DialogContent title={`Request deletion of ${ids.length} ${noun}`}>
            {/* Mounted only while open, so every opening starts blank (no effect needed). */}
            <ReasonForm
              hint={remove.kind === 'lead' ? 'An admin’s approval hides these leads; nothing is deleted.' : null}
              onCancel={() => setDialog(null)}
              onSend={(reason) => {
                setDialog(null)
                run('Requested deletion for', () => bulkRequestDeletion(remove.kind, ids, reason))
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

function ReasonForm({
  hint,
  onSend,
  onCancel,
}: {
  hint: string | null
  onSend: (reason: string) => void
  onCancel: () => void
}) {
  const [reason, setReason] = useState('')
  const clean = reason.trim()
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        if (clean) onSend(clean)
      }}
    >
      {hint && <p className="text-xs text-fg-secondary">{hint}</p>}
      <label className="block space-y-1">
        <span className="text-xs text-fg-secondary">Reason</span>
        <textarea
          autoFocus
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className="w-full rounded-md border border-line bg-background px-2 py-1 text-sm text-fg outline-none focus:border-line-strong"
        />
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!clean}>
          Send request
        </Button>
      </div>
    </form>
  )
}
