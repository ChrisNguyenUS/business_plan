import { render, screen } from '@testing-library/react'
import { Chip } from '@/components/ui/chip'
import CaseStatusChip from '@/components/cases/CaseStatusChip'

describe('Chip', () => {
  it('renders its label with the chosen tone', () => {
    render(<Chip tone="amber">Pending</Chip>)
    expect(screen.getByText('Pending').closest('[data-slot="chip"]')).toHaveAttribute('data-tone', 'amber')
  })

  it('defaults to gray', () => {
    render(<Chip>Plain</Chip>)
    expect(screen.getByText('Plain').closest('[data-slot="chip"]')).toHaveAttribute('data-tone', 'gray')
  })
})

describe('CaseStatusChip', () => {
  it('shows the sentence-case title and tone of a known status', () => {
    render(<CaseStatusChip status="rfe_issued" />)
    expect(screen.getByText('RFE issued').closest('[data-slot="chip"]')).toHaveAttribute('data-tone', 'red')
  })

  it('shows an unknown status as raw gray text instead of crashing', () => {
    render(<CaseStatusChip status="on_hold" />)
    expect(screen.getByText('on_hold').closest('[data-slot="chip"]')).toHaveAttribute('data-tone', 'gray')
  })
})
