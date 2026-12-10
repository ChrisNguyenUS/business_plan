import { act, fireEvent, render, screen } from '@testing-library/react'
import { AssistantProvider } from '@/components/ai/AssistantProvider'
import { AskAiButton } from '@/components/ai/AskAiButton'
import { CommandMenu } from '@/components/search/CommandMenu'
import { askAssistant, confirmAssistantCard } from '@/actions/ai-assistant'

const refresh = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: jest.fn() }) }))
jest.mock('@/actions/search', () => ({ searchRecords: jest.fn() }))
jest.mock('@/actions/ai-assistant', () => ({ askAssistant: jest.fn(), confirmAssistantCard: jest.fn() }))

const ask = askAssistant as jest.Mock
const confirm = confirmAssistantCard as jest.Mock
const NEW = '33333333-3333-4333-8333-333333333333'
const CLIENT = '11111111-1111-4111-8111-111111111111'

const clientCard = {
  id: 'card-1',
  type: 'create_client',
  title: 'New client',
  fields: [
    { key: 'first_name', label: 'First name', value: 'Lan', type: 'text', required: true },
    { key: 'last_name', label: 'Last name', value: 'Nguyen', type: 'text', required: true },
    { key: 'date_of_birth', label: 'Date of birth', value: '1990-03-04', type: 'date', required: true, flag: 'check' },
    { key: 'phone', label: 'Phone', value: '', type: 'phone', flag: 'invalid', raw: 'call me' },
    { key: 'marital_status', label: 'Marital status', value: '', type: 'enum', options: ['single', 'married'] },
  ],
}
const answer = (cards: unknown[] = [clientCard], reply = 'Kiểm tra rồi bấm Create.') => ({ ok: true, value: { reply, cards } })

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn()
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})
beforeEach(() => jest.clearAllMocks())

const box = () => screen.getByRole('textbox', { name: 'Message' })
async function send(text: string) {
  fireEvent.change(box(), { target: { value: text } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send' })))
}
const open = () => render(<AssistantProvider initialOpen>{null}</AssistantProvider>)

it('send → card → edit a field → Create sends the edited value and shows Created — Open', async () => {
  ask.mockResolvedValue(answer())
  confirm.mockResolvedValue({ ok: true, value: { kind: 'client', id: NEW, href: `/clients/${NEW}`, summary: 'Created client Lan Nguyen (id X).' } })
  open()
  await send('tạo khách chị Lan')
  expect(ask).toHaveBeenCalledWith([{ role: 'user', content: 'tạo khách chị Lan' }])
  expect(screen.getByText('Kiểm tra rồi bấm Create.')).toBeInTheDocument()
  const card = screen.getByRole('region', { name: 'New client' })
  expect(card).toHaveTextContent('Check this date')
  expect(card).toHaveTextContent('Could not read “call me”')

  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  fireEvent.change(screen.getByLabelText(/^First name/), { target: { value: 'Lanh' } })
  fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '713 555 0100' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create' })))

  expect(confirm).toHaveBeenCalledTimes(1)
  const sent = confirm.mock.calls[0][0]
  expect(sent.type).toBe('create_client')
  expect(sent.fields.find((f: { key: string }) => f.key === 'first_name').value).toBe('Lanh')
  expect(sent.fields.find((f: { key: string }) => f.key === 'phone').value).toBe('713 555 0100')
  expect(sent.recordRef).toBeUndefined()
  expect(JSON.stringify(sent)).not.toMatch(/label|flag|raw/)
  expect(screen.getByRole('link', { name: 'Open ↗' })).toHaveAttribute('href', `/clients/${NEW}`)
  expect(screen.queryByRole('button', { name: 'Create' })).toBeNull()
  expect(refresh).toHaveBeenCalled()

  // the result is fed back to the model on the next message, but not shown
  ask.mockResolvedValue(answer([], 'ok'))
  await send('mở case N-400')
  expect(ask.mock.calls[1][0]).toEqual([
    { role: 'user', content: 'tạo khách chị Lan' },
    { role: 'assistant', content: 'Kiểm tra rồi bấm Create.' },
    { role: 'assistant', content: 'Created client Lan Nguyen (id X).' },
    { role: 'user', content: 'mở case N-400' },
  ])
  expect(screen.queryByText('Created client Lan Nguyen (id X).')).toBeNull()
})

it('a record ref goes back with the card, without its label', async () => {
  const card = {
    id: 'card-2', type: 'add_note', title: 'New note',
    recordRef: { kind: 'client', id: CLIENT, label: 'Tran, Lan' },
    fields: [{ key: 'body', label: 'Note', value: 'Gọi lại', type: 'textarea', required: true }],
  }
  ask.mockResolvedValue(answer([card]))
  confirm.mockResolvedValue({ ok: true, value: { kind: 'note', id: null, href: `/clients/${CLIENT}`, summary: 'Added a note.' } })
  open()
  await send('ghi chú')
  expect(screen.getByRole('region', { name: 'New note' })).toHaveTextContent('Tran, Lan')
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create' })))
  expect(confirm.mock.calls[0][0].recordRef).toEqual({ kind: 'client', id: CLIENT })
})

it('a refused Create keeps the card open with the reason; Cancel hides the card', async () => {
  ask.mockResolvedValue(answer())
  confirm.mockResolvedValue({ ok: false, error: 'Phone looks invalid.' })
  open()
  await send('x')
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create' })))
  expect(screen.getByRole('alert')).toHaveTextContent('Phone looks invalid.')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('region', { name: 'New client' })).toBeNull()
})

it('Create stays disabled while a required field is blank', async () => {
  ask.mockResolvedValue(answer())
  open()
  await send('x')
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  fireEvent.change(screen.getByLabelText(/^Last name/), { target: { value: '' } })
  expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled()
})

it('duplicates are listed with Open links and the button says Create anyway', async () => {
  ask.mockResolvedValue(answer([{ ...clientCard, duplicates: [{ id: CLIENT, label: 'Nguyen, Lan', sub: 'A# A123456789' }] }]))
  open()
  await send('x')
  expect(screen.getByText('Possible duplicates:')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', `/clients/${CLIENT}`)
  expect(screen.getByRole('button', { name: 'Create anyway' })).toBeInTheDocument()
})

it('the card is compact: filled fields are rows, flagged/missing ones are inputs, empty optional ones are behind a toggle', async () => {
  ask.mockResolvedValue(answer())
  open()
  await send('x')
  const card = screen.getByRole('region', { name: 'New client' })
  // filled + clean: plain text, no input
  expect(screen.queryByLabelText(/^First name/)).toBeNull()
  expect(card).toHaveTextContent('Lan')
  // the date is a real, editable ISO value (not an empty-looking placeholder) with an amber hint and a swap
  const dob = screen.getByLabelText(/^Date of birth/) as HTMLInputElement
  expect(dob.type).toBe('date')
  expect(dob.value).toBe('1990-03-04')
  expect(card).toHaveTextContent('Check this date: read as 4 Mar 1990')
  fireEvent.click(screen.getByRole('button', { name: 'Change to 3 Apr 1990' }))
  expect(dob.value).toBe('1990-04-03')
  expect(card).not.toHaveTextContent('Check this date')
  // empty optional fields hidden until asked for
  expect(screen.queryByLabelText('Marital status')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'More fields (1)' }))
  expect(screen.getByLabelText('Marital status')).toBeInTheDocument()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create' })))
  expect(confirm.mock.calls[0][0].fields.find((f: { key: string }) => f.key === 'date_of_birth').value).toBe('1990-04-03')
})

it('messenger window: dialog, launcher when minimized, Esc minimizes, composer is focused, typing dots while waiting', async () => {
  let release: (v: unknown) => void = () => {}
  ask.mockReturnValue(new Promise((r) => (release = r)))
  render(<AssistantProvider>{null}</AssistantProvider>)
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open AI Assistant' }))
  expect(screen.getByRole('dialog', { name: 'AI Assistant' })).toBeInTheDocument()
  expect(screen.getByText('Active now')).toBeInTheDocument()
  expect(box()).toHaveFocus()
  fireEvent.change(box(), { target: { value: 'hi' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send' })))
  expect(screen.getByRole('status', { name: 'Thinking' })).toBeInTheDocument()
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
  await act(async () => release(answer([], 'hello back')))
  expect(screen.queryByRole('status', { name: 'Thinking' })).toBeNull()
  fireEvent.keyDown(box(), { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open AI Assistant' }))
  expect(screen.getByText('hello back')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Minimize' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('shows a server error and clears the box on send; Enter sends, Shift+Enter does not', async () => {
  ask.mockResolvedValue({ ok: false, error: 'Daily AI limit reached. Try again tomorrow.' })
  open()
  fireEvent.change(box(), { target: { value: 'hello' } })
  fireEvent.keyDown(box(), { key: 'Enter', shiftKey: true })
  expect(ask).not.toHaveBeenCalled()
  await act(async () => fireEvent.keyDown(box(), { key: 'Enter' }))
  expect(ask).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('alert')).toHaveTextContent('Daily AI limit reached')
  expect(box()).toHaveValue('')
})

it('the conversation survives closing and reopening; New chat clears it', async () => {
  ask.mockResolvedValue(answer([], 'First answer'))
  render(
    <AssistantProvider initialOpen>
      <AskAiButton label="Open AI" />
    </AssistantProvider>
  )
  await send('one')
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByText('First answer')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open AI' }))
  expect(screen.getByText('First answer')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
  expect(screen.queryByText('First answer')).toBeNull()
})

it('Cmd+J and Ctrl+J toggle the panel', () => {
  render(<AssistantProvider>{null}</AssistantProvider>)
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.keyDown(window, { key: 'j', metaKey: true })
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'j', ctrlKey: true })
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('AskAiButton opens with the prefilled text; without the provider it renders nothing', () => {
  const { container, unmount } = render(<AskAiButton label="x" prefill="a" />)
  expect(container).toBeEmptyDOMElement()
  unmount()
  render(
    <AssistantProvider>
      <AskAiButton label="New client from note" prefill={'Create a new client from this note:\n'} />
    </AssistantProvider>
  )
  fireEvent.click(screen.getByRole('button', { name: 'New client from note' }))
  expect(box()).toHaveValue('Create a new client from this note:\n')
})

it('starter chips fill the box instead of sending', () => {
  open()
  fireEvent.click(screen.getByRole('button', { name: 'Create client from note' }))
  expect(box()).toHaveValue('Create a new client from this note:\n')
  expect(ask).not.toHaveBeenCalled()
})

it('Cmd+K offers Ask AI with the typed query only when the assistant is mounted', async () => {
  render(
    <AssistantProvider>
      <CommandMenu isAdmin={false} favorites={[]} />
    </AssistantProvider>
  )
  fireEvent.keyDown(window, { key: 'k', metaKey: true })
  fireEvent.change(screen.getByPlaceholderText(/Search records/), { target: { value: 'nhắc gọi anh Minh' } })
  await act(async () => fireEvent.click(screen.getByText('Ask AI: nhắc gọi anh Minh')))
  expect(box()).toHaveValue('nhắc gọi anh Minh')
})

it('Cmd+K has no Ask AI item without the assistant', () => {
  render(<CommandMenu isAdmin={false} favorites={[]} />)
  fireEvent.keyDown(window, { key: 'k', metaKey: true })
  expect(screen.queryByText(/Ask AI/)).toBeNull()
})

describe('auto-continue after Create', () => {
  const eb3Card = { id: 'card-9', type: 'create_eb3_case', title: 'New EB-3 case', recordRef: { kind: 'client', id: NEW, label: 'Doe, John' }, fields: [{ key: 'path', label: 'Path', value: 'us_aos', type: 'enum', options: ['us_aos'], required: true }] }
  const saved = { ok: true, value: { kind: 'client', id: NEW, href: `/clients/${NEW}`, summary: `Created client John Doe (id ${NEW}).` } }
  const create = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Create' })))

  it('with steps recorded: one hidden follow-up after Create, shown only as the assistant reply; the new card still needs a click', async () => {
    ask.mockResolvedValueOnce({ ok: true, value: { reply: 'Thẻ khách.', cards: [clientCard], remaining: 'mở hồ sơ EB-3' } })
    ask.mockResolvedValueOnce(answer([eb3Card], 'Thẻ EB-3.'))
    confirm.mockResolvedValue(saved)
    open()
    await send('tạo khách John Doe và mở EB3')
    await create()
    expect(ask).toHaveBeenCalledTimes(2)
    const history = ask.mock.calls[1][0]
    expect(history[history.length - 1].role).toBe('user')
    expect(history[history.length - 1].content).toContain(`(id ${NEW})`)
    expect(history[history.length - 1].content).toContain('mở hồ sơ EB-3')
    expect(screen.getByText('Thẻ EB-3.')).toBeInTheDocument()
    expect(screen.queryByText(/Tiếp tục các bước còn lại/)).toBeNull()
    // not auto-confirmed
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument()
  })

  it('shows the typing dots while the follow-up is running', async () => {
    let release: (v: unknown) => void = () => {}
    ask.mockResolvedValueOnce({ ok: true, value: { reply: 'Thẻ khách.', cards: [clientCard], remaining: 'x' } })
    ask.mockImplementationOnce(() => new Promise((r) => (release = r)))
    confirm.mockResolvedValue(saved)
    open()
    await send('x')
    await create()
    expect(screen.getByRole('status', { name: 'Thinking' })).toBeInTheDocument()
    await act(async () => release(answer([], 'Xong.')))
    expect(screen.queryByRole('status', { name: 'Thinking' })).toBeNull()
  })

  it('without recorded steps nothing is sent', async () => {
    ask.mockResolvedValue(answer())
    confirm.mockResolvedValue(saved)
    open()
    await send('x')
    await create()
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('does not continue after Cancel, and stops after 3 auto-continues', async () => {
    ask.mockResolvedValue({ ok: true, value: { reply: 'again', cards: [{ ...clientCard, id: 'c' }], remaining: 'more' } })
    confirm.mockResolvedValue(saved)
    open()
    await send('x')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(ask).toHaveBeenCalledTimes(1)

    // fresh chat: every reply keeps asking for more, the loop must stop at 3
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
    let n = 0
    ask.mockClear()
    ask.mockImplementation(async () => ({ ok: true, value: { reply: `r${n}`, cards: [{ ...clientCard, id: `c${++n}` }], remaining: 'more' } }))
    await send('y')
    for (let i = 0; i < 5; i++) {
      const btn = screen.queryByRole('button', { name: 'Create' })
      if (!btn) break
      await act(async () => fireEvent.click(btn))
    }
    expect(ask).toHaveBeenCalledTimes(1 + 3)
  })
})
