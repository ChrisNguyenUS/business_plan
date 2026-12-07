import { render, screen, within } from '@testing-library/react'
import { Eb3MessageInbox } from '@/components/eb3/Eb3MessageInbox'
import type { InboxRow } from '@/lib/eb3/messages-db'

const row = (over: Partial<InboxRow>): InboxRow => ({
  key: 'eb3:c1', kind: 'eb3', href: '/eb3/c1', label: 'EB-3', clientName: 'Tran, Lan', unread: 2, lastAt: '2026-12-06T11:00:00Z', preview: 'Later', ...over,
})

describe('Eb3MessageInbox', () => {
  it('shows EB-3 and job conversations with their label and link', () => {
    render(<Eb3MessageInbox rows={[row({}), row({ key: 'job:j1', kind: 'job', href: '/jobs/j1', label: 'Texas LLC formation', clientName: 'Pham, Minh', unread: 1 })]} />)
    const links = screen.getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/eb3/c1', '/jobs/j1'])
    expect(links[0].textContent).toContain('EB-3')
    expect(links[1].textContent).toContain('Texas LLC formation')
    expect(links[1].textContent).toContain('Pham, Minh')
    expect(links[1].textContent).toContain('1 new')
  })

  it('shows the count, preview and time of a conversation', () => {
    render(<Eb3MessageInbox rows={[row({ preview: 'When is my interview?', lastAt: '2026-12-06T16:00:00Z' })]} />)
    const item = screen.getByRole('link', { name: /Tran, Lan/ })
    expect(within(item).getByText(/2 new/)).toBeInTheDocument()
    expect(within(item).getByText('When is my interview?')).toBeInTheDocument()
    expect(within(item).getByText(/Dec 6, 2026/)).toBeInTheDocument()
  })

  it('says when nothing is unread', () => {
    render(<Eb3MessageInbox rows={[]} />)
    expect(screen.getByText('No unread messages from clients.')).toBeTruthy()
  })
})
