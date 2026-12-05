import { act, fireEvent, render, screen } from '@testing-library/react'
import { TaskItem } from '@/components/tasks/TaskItem'
import { deleteTask, setTaskDone } from '@/actions/tasks'
import type { TaskRow } from '@/lib/tasks/types'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
jest.mock('@/actions/tasks', () => ({
  setTaskDone: jest.fn(),
  deleteTask: jest.fn(),
  updateTask: jest.fn(async (_id: string, _f: string, value: string | null) => ({ ok: true, value: { value } })),
}))

const ID = '11111111-1111-4111-8111-111111111111'
const CASE = '22222222-2222-4222-8222-222222222222'
const task = (over: Partial<TaskRow> = {}): TaskRow => ({
  id: ID,
  title: 'Call client',
  due_on: '2026-12-03',
  done_at: null,
  record: { kind: 'case', id: CASE, label: 'Doe, John' },
  ...over,
})

beforeEach(() => jest.clearAllMocks())

it('ticks done at once and keeps it when saved', async () => {
  ;(setTaskDone as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<TaskItem task={task()} today="2026-12-04" />)
  await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: 'Done: Call client' })))
  expect(setTaskDone).toHaveBeenCalledWith(ID, true)
  expect(screen.getByRole('checkbox', { name: 'Done: Call client' })).toBeChecked()
})

it('puts the box back and says why when ticking fails', async () => {
  ;(setTaskDone as jest.Mock).mockResolvedValue({ ok: false, error: 'Task not found or not editable.' })
  render(<TaskItem task={task()} today="2026-12-04" />)
  await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: 'Done: Call client' })))
  expect(screen.getByRole('checkbox', { name: 'Done: Call client' })).not.toBeChecked()
  expect(screen.getByRole('alert')).toHaveTextContent('Not saved: Task not found or not editable.')
})

it('marks an overdue date and links the record when asked', () => {
  render(<TaskItem task={task()} today="2026-12-04" showRecord />)
  expect(screen.getByRole('button', { name: 'Edit Due date' })).toHaveTextContent('12/03/2026')
  expect(screen.getByRole('button', { name: 'Edit Due date' }).querySelector('[data-tone="overdue"]')).not.toBeNull()
  expect(screen.getByRole('link', { name: 'Doe, John' })).toHaveAttribute('href', `/cases/${CASE}`)
})

it('deletes after confirming, and comes back if the delete fails', async () => {
  ;(deleteTask as jest.Mock).mockResolvedValue({ ok: false, error: 'Task not found or not editable.' })
  render(<TaskItem task={task()} today="2026-12-04" />)
  fireEvent.click(screen.getByRole('button', { name: 'Delete task Call client' }))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Delete' })))
  expect(deleteTask).toHaveBeenCalledWith(ID)
  expect(screen.getByRole('checkbox', { name: 'Done: Call client' })).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('Not saved: Task not found or not editable.')
})
