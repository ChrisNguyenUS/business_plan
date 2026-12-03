import { fireEvent, render, screen } from '@testing-library/react'
import RequestDeletionButton from '@/components/deletion/RequestDeletionButton'

jest.mock('@/actions/deletion-requests', () => ({ requestDeletion: jest.fn() }))

// The button sits in the 44px page header; its reason panel floats below it,
// so the button must stay rendered to anchor the panel.
it('keeps the request button rendered while the reason panel is open', () => {
  render(<RequestDeletionButton entityType="case" entityId="c1" alreadyPending={false} />)
  fireEvent.click(screen.getByRole('button', { name: /request deletion/i }))
  expect(screen.getByRole('textbox')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /request deletion/i })).toBeInTheDocument()
})
