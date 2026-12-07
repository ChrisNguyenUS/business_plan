import { render, screen } from '@testing-library/react'
import { NewDocumentsChip } from '@/components/jobs/NewDocumentsChip'

it('counts documents waiting for review and hides when there are none', () => {
  const { container, rerender } = render(<NewDocumentsChip documents={[{ status: 'approved' }]} />)
  expect(container.textContent).toBe('')
  rerender(<NewDocumentsChip documents={undefined} />)
  expect(container.textContent).toBe('')
  rerender(<NewDocumentsChip documents={[{ status: 'uploaded' }]} />)
  expect(screen.getByText('1 new document')).toBeTruthy()
  rerender(<NewDocumentsChip documents={[{ status: 'uploaded' }, { status: 'uploaded' }]} />)
  expect(screen.getByText('2 new documents')).toBeTruthy()
})
