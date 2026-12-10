import { act, fireEvent, render, screen } from '@testing-library/react'
import { AiChat } from '@/components/peek/AiChat'
import { PeekTabs } from '@/components/peek/PeekTabs'
import { applyRecordAIProposal, askRecordAI } from '@/actions/ai-chat'

const refresh = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
jest.mock('@/actions/ai-chat', () => ({ askRecordAI: jest.fn(), applyRecordAIProposal: jest.fn() }))

const ask = askRecordAI as jest.Mock
const apply = applyRecordAIProposal as jest.Mock
const PEEK = 'client:11111111-1111-4111-8111-111111111111'

const payload = { type: 'field', field: 'email', form_id: null, value: 'lan@example.com', title: null, due_on: null }
const answer = {
  ok: true,
  value: {
    reply: 'Email is empty.',
    proposals: [{ id: 'p1', type: 'field', label: 'Email', before: '(empty)', after: 'lan@example.com', payload }],
  },
}

beforeEach(() => jest.clearAllMocks())

async function send(text: string) {
  fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: text } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send' })))
}

it('shows starter chips when empty and sends one on click', async () => {
  ask.mockResolvedValue({ ok: true, value: { reply: 'Summary.', proposals: [] } })
  render(<AiChat peek={PEEK} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Summarize this case' })))
  expect(ask).toHaveBeenCalledWith(PEEK, [{ role: 'user', content: 'Summarize this case' }])
  expect(screen.getByText('Summary.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'What is missing?' })).toBeNull()
})

it('sends the history with the new message, shows the reply and clears the box', async () => {
  ask.mockResolvedValueOnce({ ok: true, value: { reply: 'First answer', proposals: [] } })
  ask.mockResolvedValueOnce({ ok: true, value: { reply: 'Second answer', proposals: [] } })
  render(<AiChat peek={PEEK} />)
  await send('one')
  await send('two')
  expect(ask.mock.calls[1][1]).toEqual([
    { role: 'user', content: 'one' },
    { role: 'assistant', content: 'First answer' },
    { role: 'user', content: 'two' },
  ])
  expect(screen.getByText('Second answer')).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('')
})

it('Enter sends, Shift+Enter does not', async () => {
  ask.mockResolvedValue({ ok: true, value: { reply: 'ok', proposals: [] } })
  render(<AiChat peek={PEEK} />)
  const box = screen.getByRole('textbox', { name: 'Message' })
  fireEvent.change(box, { target: { value: 'hello' } })
  fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })
  expect(ask).not.toHaveBeenCalled()
  await act(async () => fireEvent.keyDown(box, { key: 'Enter' }))
  expect(ask).toHaveBeenCalledTimes(1)
})

it('shows an error line when the question fails', async () => {
  ask.mockResolvedValue({ ok: false, error: 'Daily AI limit reached. Try again tomorrow.' })
  render(<AiChat peek={PEEK} />)
  await send('hi')
  expect(screen.getByRole('alert')).toHaveTextContent('Daily AI limit reached')
})

it('Confirm applies the proposal, shows Saved and refreshes the panel', async () => {
  ask.mockResolvedValue(answer)
  apply.mockResolvedValue({ ok: true, value: null })
  render(<AiChat peek={PEEK} />)
  await send('email?')
  expect(screen.getByText('Email')).toBeInTheDocument()
  expect(screen.getByText('(empty)')).toBeInTheDocument()
  expect(screen.getByText('lan@example.com')).toBeInTheDocument()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Confirm' })))
  expect(apply).toHaveBeenCalledWith(PEEK, payload)
  expect(screen.getByText('Saved')).toBeInTheDocument()
  expect(refresh).toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull()
})

it('shows the error on the card when applying fails, and Dismiss hides a card', async () => {
  ask.mockResolvedValue(answer)
  apply.mockResolvedValue({ ok: false, error: 'Client not found or not editable.' })
  render(<AiChat peek={PEEK} />)
  await send('email?')
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Confirm' })))
  expect(screen.getByText('Client not found or not editable.')).toBeInTheDocument()
  expect(refresh).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByText('lan@example.com')).toBeNull()
})

it('tabs: no tab bar without AI; with AI the chat is behind the AI tab', () => {
  const { rerender } = render(
    <PeekTabs aiEnabled={false} peek={PEEK}>
      <p>details body</p>
    </PeekTabs>
  )
  expect(screen.queryByRole('tab', { name: 'AI' })).toBeNull()
  expect(screen.getByText('details body')).toBeVisible()
  rerender(
    <PeekTabs aiEnabled peek={PEEK}>
      <p>details body</p>
    </PeekTabs>
  )
  expect(screen.getByText('details body')).toBeVisible()
  expect(screen.getByLabelText('Message')).not.toBeVisible()
  fireEvent.click(screen.getByRole('tab', { name: 'AI' }))
  expect(screen.getByLabelText('Message')).toBeVisible()
  expect(screen.getByText('details body')).not.toBeVisible()
})
