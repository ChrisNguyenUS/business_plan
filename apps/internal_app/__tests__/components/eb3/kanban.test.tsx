import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { Eb3Kanban, type KanbanCard } from '@/components/eb3/Eb3Kanban'
import { changeEb3Stage } from '@/actions/eb3'

const push = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
jest.mock('@/actions/eb3', () => ({ changeEb3Stage: jest.fn() }))
const changeStage = changeEb3Stage as jest.Mock

const card = (over: Partial<KanbanCard> = {}): KanbanCard => ({
  id: 'c1',
  name: 'Nguyen, An',
  employer: 'Acme Poultry',
  stage: 'screening',
  path: 'vn_consular',
  pd: { status: 'no_pd' },
  daysInStage: 3,
  ...over,
})

function transfer() {
  const data: Record<string, string> = {}
  return {
    setData: (type: string, value: string) => {
      data[type] = value
    },
    getData: (type: string) => data[type] ?? '',
    effectAllowed: '',
    dropEffect: '',
  }
}

const column = (label: string) => screen.getByRole('region', { name: label })

function drag(name: string, to: string) {
  const dt = transfer()
  fireEvent.dragStart(screen.getByText(name).closest('li')!, { dataTransfer: dt })
  fireEvent.dragOver(column(to), { dataTransfer: dt })
  fireEvent.drop(column(to), { dataTransfer: dt })
}

beforeEach(() => changeStage.mockReset())

it('draws one column per stage with its cards', () => {
  render(<Eb3Kanban cards={[card()]} columns={['screening', 'contract']} />)
  expect(within(column('Screening')).getByText('Nguyen, An')).toBeInTheDocument()
  expect(within(column('Contract signed')).queryByText('Nguyen, An')).toBeNull()
  expect(screen.getByText('3d')).toBeInTheDocument()
})

it('moves a card and saves the new stage', async () => {
  changeStage.mockResolvedValue({ ok: true, value: null })
  render(<Eb3Kanban cards={[card()]} columns={['screening', 'contract']} />)
  drag('Nguyen, An', 'Contract signed')
  expect(within(column('Contract signed')).getByText('Nguyen, An')).toBeInTheDocument()
  expect(changeStage).toHaveBeenCalledWith('c1', 'contract')
  await act(async () => {})
})

it('puts the card back and says why when saving fails', async () => {
  changeStage.mockResolvedValue({ ok: false, error: 'EB-3 case not found or not editable.' })
  render(<Eb3Kanban cards={[card()]} columns={['screening', 'contract']} />)
  drag('Nguyen, An', 'Contract signed')
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not move Nguyen, An: EB-3 case not found or not editable.')
  expect(within(column('Screening')).getByText('Nguyen, An')).toBeInTheDocument()
})

it('ignores a drop on the same column, on a stage of the other path, or of a dragged link', () => {
  render(<Eb3Kanban cards={[card()]} columns={['screening', 'i485_filed']} />)
  drag('Nguyen, An', 'Screening')
  drag('Nguyen, An', 'I-485 filed')
  const link = transfer()
  link.setData('text/plain', 'https://example.com')
  fireEvent.drop(column('I-485 filed'), { dataTransfer: link })
  expect(changeStage).not.toHaveBeenCalled()
  expect(within(column('Screening')).getByText('Nguyen, An')).toBeInTheDocument()
})

it('lets fresh server data win over an earlier drag (another person moved the card)', async () => {
  changeStage.mockResolvedValue({ ok: true, value: null })
  const columns: KanbanCard['stage'][] = ['screening', 'contract', 'employer_match']
  const { rerender } = render(<Eb3Kanban cards={[card()]} columns={columns} />)
  drag('Nguyen, An', 'Contract signed')
  await act(async () => {})
  rerender(<Eb3Kanban cards={[card({ stage: 'contract' })]} columns={columns} />)
  rerender(<Eb3Kanban cards={[card({ stage: 'employer_match' })]} columns={columns} />)
  expect(within(column('Employer matched')).getByText('Nguyen, An')).toBeInTheDocument()
})

it('opens the side panel when a card name is clicked', () => {
  const id = '11111111-1111-4111-8111-111111111111'
  window.history.pushState({}, '', '/eb3?view=kanban')
  render(<Eb3Kanban cards={[card({ id })]} columns={['screening']} />)
  fireEvent.click(screen.getByRole('link', { name: 'Nguyen, An' }))
  expect(push).toHaveBeenCalledWith(`/eb3?view=kanban&peek=eb3%3A${id}`, { scroll: false })
})
