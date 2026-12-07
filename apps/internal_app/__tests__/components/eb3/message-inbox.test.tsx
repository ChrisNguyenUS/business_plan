import { render, screen, within } from '@testing-library/react'
import { Eb3MessageInbox } from '@/components/eb3/Eb3MessageInbox'

describe('Eb3MessageInbox', () => {
  it('shows the empty state', () => {
    render(<Eb3MessageInbox rows={[]} />)
    expect(screen.getByText('No unread messages from clients.')).toBeInTheDocument()
  })

  it('lists each case with name, count, preview and a link to the case', () => {
    render(<Eb3MessageInbox rows={[{ caseId: 'c1', clientName: 'Tran, Lan', unread: 2, lastAt: '2026-12-06T16:00:00Z', preview: 'When is my interview?' }]} />)
    const item = screen.getByRole('link', { name: /Tran, Lan/ })
    expect(item.getAttribute('href')).toBe('/eb3/c1')
    expect(within(item).getByText('2 new')).toBeInTheDocument()
    expect(within(item).getByText('When is my interview?')).toBeInTheDocument()
    expect(within(item).getByText(/Dec 6, 2026/)).toBeInTheDocument()
  })
})
