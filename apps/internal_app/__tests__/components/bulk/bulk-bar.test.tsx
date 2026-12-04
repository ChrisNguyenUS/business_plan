import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { User } from 'lucide-react'
import { BulkTable } from '@/components/bulk/BulkTable'
import { DataRow, DataSelectCell, DataTable } from '@/components/ui/data-table'
import { bulkDelete, bulkRequestDeletion, bulkSetCaseStatus, bulkSetLeadHidden } from '@/actions/bulk'
import type { BulkConfig, BulkRow } from '@/lib/bulk/types'

const refresh = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh }), unstable_rethrow: () => {} }))
jest.mock('@/actions/bulk', () => ({
  bulkSetCaseStatus: jest.fn(),
  bulkSetEb3Stage: jest.fn(),
  bulkDelete: jest.fn(),
  bulkRequestDeletion: jest.fn(),
  bulkSetLeadHidden: jest.fn(),
}))

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})
beforeEach(() => jest.clearAllMocks())

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const rows: BulkRow[] = [
  { id: A, label: 'Nguyen, An', csv: ['Nguyen, An', A] },
  { id: B, label: 'Tran, Binh', csv: ['Tran, Binh', B] },
]
const config = (over: Partial<BulkConfig> = {}): BulkConfig => ({
  page: 'cases',
  noun: ['case', 'cases'],
  csvColumns: ['Client', 'ID'],
  ...over,
})
function setup(c: BulkConfig = config()) {
  return render(
    <BulkTable rows={rows} config={c}>
      <DataTable selectable columns={[{ key: 'client', label: 'Client', icon: User }]}>
        {rows.map((row) => (
          <DataRow key={row.id}>
            <DataSelectCell id={row.id} label={row.label} />
          </DataRow>
        ))}
      </DataTable>
    </BulkTable>
  )
}
const tick = (label: string) => fireEvent.click(screen.getByRole('checkbox', { name: `Select ${label}` }))
const button = (name: string) => screen.getByRole('button', { name })
const ok = (done: string[], skipped: { id: string; reason: string }[] = []) => ({ ok: true, value: { done, skipped } })

it('shows the bar only while rows are selected', () => {
  setup()
  expect(screen.queryByRole('toolbar')).toBeNull()
  tick('Nguyen, An')
  expect(screen.getByRole('toolbar')).toHaveTextContent('1 selected')
  fireEvent.click(button('Clear selection'))
  expect(screen.queryByRole('toolbar')).toBeNull()
})

it('offers admins Delete and staff Request deletion', () => {
  const { unmount } = setup(config({ remove: { mode: 'delete', kind: 'case' } }))
  tick('Nguyen, An')
  expect(button('Delete')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Request deletion' })).toBeNull()
  unmount()
  setup(config({ remove: { mode: 'request', kind: 'case' } }))
  tick('Nguyen, An')
  expect(button('Request deletion')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
})

it('changes the status, keeps skipped rows selected and names them', async () => {
  ;(bulkSetCaseStatus as jest.Mock).mockResolvedValue(ok([A], [{ id: B, reason: 'Case not found or not editable.' }]))
  setup(config({ status: { kind: 'case', label: 'Change status', options: [{ value: 'approved', label: 'Approved' }] } }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all rows' }))
  fireEvent.keyDown(button('Change status'), { key: 'Enter' })
  await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Approved' })))
  expect(bulkSetCaseStatus).toHaveBeenCalledWith([A, B], 'approved')
  expect(await screen.findByRole('status')).toHaveTextContent('Updated 1 · Skipped 1')
  expect(screen.getByText('Tran, Binh: Case not found or not editable.')).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Select Tran, Binh' })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('checkbox', { name: 'Select Nguyen, An' })).toHaveAttribute('aria-checked', 'false')
  expect(refresh).toHaveBeenCalled()
})

it('asks before deleting, then deletes', async () => {
  ;(bulkDelete as jest.Mock).mockResolvedValue(ok([A]))
  setup(config({ remove: { mode: 'delete', kind: 'case' } }))
  tick('Nguyen, An')
  fireEvent.click(button('Delete'))
  const dialog = screen.getByRole('dialog', { name: 'Delete 1 case?' })
  expect(bulkDelete).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' })))
  expect(bulkDelete).toHaveBeenCalledWith('case', [A])
  expect(await screen.findByRole('status')).toHaveTextContent('Deleted 1')
})

it('sends one reason for every selected row', async () => {
  ;(bulkRequestDeletion as jest.Mock).mockResolvedValue(ok([A, B]))
  setup(config({ remove: { mode: 'request', kind: 'case' } }))
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select all rows' }))
  fireEvent.click(button('Request deletion'))
  const dialog = screen.getByRole('dialog', { name: 'Request deletion of 2 cases' })
  expect(within(dialog).getByRole('button', { name: 'Send request' })).toBeDisabled()
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Reason' }), { target: { value: ' Duplicate ' } })
  await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Send request' })))
  expect(bulkRequestDeletion).toHaveBeenCalledWith('case', [A, B], 'Duplicate')
})

it('shows the refusal when the action says no', async () => {
  ;(bulkSetLeadHidden as jest.Mock).mockResolvedValue({ ok: false, error: 'Only an admin can do this.' })
  setup(config({ page: 'leads', noun: ['lead', 'leads'], hide: true }))
  tick('Nguyen, An')
  await act(async () => fireEvent.click(button('Hide')))
  expect(bulkSetLeadHidden).toHaveBeenCalledWith([A], true)
  expect(await screen.findByRole('alert')).toHaveTextContent('Only an admin can do this.')
})

it('keeps the selection and says so when the call fails', async () => {
  ;(bulkSetLeadHidden as jest.Mock).mockRejectedValue(new Error('offline'))
  setup(config({ page: 'leads', noun: ['lead', 'leads'], hide: false }))
  tick('Nguyen, An')
  await act(async () => fireEvent.click(button('Unhide')))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not finish. Refresh to see what changed.')
  expect(screen.getByRole('checkbox', { name: 'Select Nguyen, An' })).toHaveAttribute('aria-checked', 'true')
})

it('exports only the selected rows, in table order', async () => {
  const names: string[] = []
  const blobs: Blob[] = []
  URL.createObjectURL = jest.fn((blob: Blob) => {
    blobs.push(blob)
    return 'blob:csv'
  })
  URL.revokeObjectURL = jest.fn()
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download)
  })
  setup()
  tick('Tran, Binh')
  fireEvent.click(button('Export CSV'))
  expect(names[0]).toMatch(/^cases-\d{4}-\d{2}-\d{2}\.csv$/)
  // Read raw bytes: readAsText would drop the BOM this test is checking for.
  const bytes = await new Promise<Uint8Array>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.readAsArrayBuffer(blobs[0])
  })
  expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf])
  expect(Buffer.from(bytes).toString('utf8')).toBe(`﻿Client,ID\r\n"Tran, Binh",${B}\r\n`)
  click.mockRestore()
})

it('says it is working while a batch runs, then shows any notice', async () => {
  let finish: (value: unknown) => void = () => {}
  ;(bulkRequestDeletion as jest.Mock).mockReturnValue(new Promise((resolve) => (finish = resolve)))
  setup(config({ remove: { mode: 'request', kind: 'case' } }))
  tick('Nguyen, An')
  fireEvent.click(button('Request deletion'))
  const dialog = screen.getByRole('dialog')
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Reason' }), { target: { value: 'Duplicate' } })
  await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Send request' })))
  expect(screen.getByRole('toolbar')).toHaveTextContent('Working on 1 case…')
  await act(async () =>
    finish({ ok: true, value: { done: [A], skipped: [], notice: 'The admin email was not sent for 1 request.' } })
  )
  expect(await screen.findByRole('status')).toHaveTextContent(
    'Requested deletion for 1 · The admin email was not sent for 1 request.'
  )
})
