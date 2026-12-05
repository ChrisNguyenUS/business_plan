import { act, render, screen, within } from '@testing-library/react'
import { FOCUS_NEW_TASK_EVENT } from '@/lib/tasks/focus'
import { MyTasks } from '@/components/tasks/MyTasks'
import type { TaskRow } from '@/lib/tasks/types'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
jest.mock('@/actions/tasks', () => ({ addTask: jest.fn(), setTaskDone: jest.fn(), deleteTask: jest.fn(), updateTask: jest.fn() }))

const row = (id: string, due_on: string | null): TaskRow => ({ id, title: `Task ${id}`, due_on, done_at: null, record: null })

it('groups my open tasks by when they are due', () => {
  render(<MyTasks today="2026-12-04" tasks={[row('a', '2026-12-01'), row('b', '2026-12-04'), row('c', '2026-12-06'), row('d', null)]} />)
  const panel = screen.getByRole('region', { name: 'My tasks' })
  for (const [heading, title] of [['Overdue', 'Task a'], ['Today', 'Task b'], ['Upcoming', 'Task c'], ['No date', 'Task d']]) {
    const group = within(panel).getByRole('group', { name: heading })
    expect(within(group).getByRole('checkbox', { name: `Done: ${title}` })).toBeInTheDocument()
  }
})

it('shows ten per group and counts the rest', () => {
  const many = Array.from({ length: 12 }, (_, i) => row(String(i), '2026-12-01'))
  render(<MyTasks today="2026-12-04" tasks={many} />)
  const group = screen.getByRole('group', { name: 'Overdue' })
  expect(within(group).getAllByRole('checkbox')).toHaveLength(10)
  expect(within(group).getByText('+2 more')).toBeInTheDocument()
})

it('says when there is nothing open', () => {
  render(<MyTasks today="2026-12-04" tasks={[]} />)
  expect(screen.getByText('No open tasks')).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'New task' })).toBeInTheDocument()
})

it('lists a task due weeks from now under Later instead of hiding it', () => {
  render(<MyTasks today="2026-12-04" tasks={[row('far', '2027-01-20')]} />)
  const group = screen.getByRole('group', { name: 'Later' })
  expect(within(group).getByRole('checkbox', { name: 'Done: Task far' })).toBeInTheDocument()
  expect(screen.queryByText('No open tasks')).not.toBeInTheDocument()
})

it('puts the cursor in Add a task when opened from New task', () => {
  render(<MyTasks today="2026-12-04" tasks={[]} focusAdd />)
  expect(screen.getByRole('textbox', { name: 'New task' })).toHaveFocus()
})

it('takes focus again when New task is chosen while already on the Dashboard', () => {
  render(<MyTasks today="2026-12-04" tasks={[]} focusAdd />)
  const field = screen.getByRole('textbox', { name: 'New task' })
  field.blur()
  act(() => void window.dispatchEvent(new Event(FOCUS_NEW_TASK_EVENT)))
  expect(field).toHaveFocus()
})
