import { act, fireEvent, render, screen } from '@testing-library/react'
import { ViewNameDialog } from '@/components/views/ViewNameDialog'

const setup = (onSubmit: (name: string) => Promise<string | null>, initialName = '') =>
  render(<ViewNameDialog open onOpenChange={() => {}} title="Save view" initialName={initialName} onSubmit={onSubmit} />)

it('keeps Save disabled while the name is blank', () => {
  setup(jest.fn())
  const input = screen.getByLabelText('View name')
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  fireEvent.change(input, { target: { value: '   ' } })
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  fireEvent.change(input, { target: { value: 'Hot leads' } })
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
})

it('sends the trimmed name and locks Save while saving', async () => {
  let finish: (v: string | null) => void = () => {}
  const onSubmit = jest.fn(() => new Promise<string | null>((resolve) => (finish = resolve)))
  setup(onSubmit)
  fireEvent.change(screen.getByLabelText('View name'), { target: { value: '  Hot leads ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(onSubmit).toHaveBeenCalledWith('Hot leads')
  expect(screen.getByRole('button', { name: /saving/i })).toBeDisabled()
  await act(async () => finish(null))
})

it('shows the error the save returns', async () => {
  setup(jest.fn().mockResolvedValue('Name must be 1–60 characters.'), 'x')
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Name must be 1–60 characters.')
})
