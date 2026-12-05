import { fireEvent, render, screen, within } from '@testing-library/react'
import { TasksPanel } from '@/components/tasks/TasksPanel'
import type { TaskRow } from '@/lib/tasks/types'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
jest.mock('@/actions/tasks', () => ({ addTask: jest.fn(), setTaskDone: jest.fn(), deleteTask: jest.fn(), updateTask: jest.fn() }))

const CASE = '22222222-2222-4222-8222-222222222222'
const row = (id: string, title: string, due_on: string | null, done_at: string | null = null): TaskRow => ({
  id, title, due_on, done_at, record: { kind: 'case', id: CASE, label: 'Doe, John' },
})

it('lists open tasks by date and hides done ones behind a toggle', () => {
  render(
    <TasksPanel
      link={{ kind: 'case', id: CASE }}
      today="2026-12-04"
      tasks={[row('1', 'Later', '2026-12-20'), row('2', 'Sooner', '2026-12-05'), row('3', 'Finished', null, '2026-12-01T00:00:00Z')]}
    />
  )
  const panel = screen.getByRole('region', { name: 'Tasks' })
  const titles = within(panel).getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'))
  expect(titles).toEqual(['Done: Sooner', 'Done: Later'])
  fireEvent.click(within(panel).getByRole('button', { name: 'Show done (1)' }))
  expect(within(panel).getByRole('checkbox', { name: 'Done: Finished' })).toBeChecked()
  expect(within(panel).getByRole('button', { name: 'Hide done' })).toBeInTheDocument()
})

it('says so when there is nothing to do', () => {
  render(<TasksPanel link={{ kind: 'case', id: CASE }} today="2026-12-04" tasks={[]} />)
  expect(screen.getByText('No open tasks on this record.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Show done/ })).toBeNull()
})
