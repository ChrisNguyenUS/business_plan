import { act, fireEvent, render, screen } from '@testing-library/react'
import { AddTaskRow } from '@/components/tasks/AddTaskRow'
import { addTask } from '@/actions/tasks'

jest.mock('next/navigation', () => ({ unstable_rethrow: () => {} }))
jest.mock('@/actions/tasks', () => ({ addTask: jest.fn() }))

const CLIENT = '33333333-3333-4333-8333-333333333333'

beforeEach(() => jest.clearAllMocks())

it('adds a task on the record and clears the row', async () => {
  ;(addTask as jest.Mock).mockResolvedValue({ ok: true, value: { id: 'x' } })
  render(<AddTaskRow link={{ kind: 'client', id: CLIENT }} />)
  fireEvent.change(screen.getByRole('textbox', { name: 'New task' }), { target: { value: 'Get I-94' } })
  fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2026-12-10' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add' })))
  expect(addTask).toHaveBeenCalledWith({ title: 'Get I-94', due_on: '2026-12-10', link: { kind: 'client', id: CLIENT } })
  expect(screen.getByRole('textbox', { name: 'New task' })).toHaveValue('')
})

it('says what is wrong without calling the server', async () => {
  render(<AddTaskRow link={null} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add' })))
  expect(addTask).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('Title is required.')
})

it('keeps the text and shows the server refusal', async () => {
  ;(addTask as jest.Mock).mockResolvedValue({ ok: false, error: 'Could not add the task.' })
  render(<AddTaskRow link={null} />)
  fireEvent.change(screen.getByRole('textbox', { name: 'New task' }), { target: { value: 'Call' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add' })))
  expect(screen.getByRole('textbox', { name: 'New task' })).toHaveValue('Call')
  expect(screen.getByRole('alert')).toHaveTextContent('Could not add the task.')
})
