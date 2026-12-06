import { fireEvent, render, screen } from '@testing-library/react'
import { Eb3FieldCard } from '@/components/eb3/Eb3FieldCard'
import { JOB_FIELDS } from '@/lib/eb3/fields'

jest.mock('@/actions/eb3', () => ({ updateEb3Fields: jest.fn() }))

it('shows a job card with hours and a multi-line description, blanks as a dash', () => {
  render(
    <Eb3FieldCard
      caseId="c1"
      group="job"
      title="Job details"
      fields={JOB_FIELDS}
      values={{ hours_per_week: 37.5, job_description: 'Line one\nLine two', soc_code: null }}
    />
  )
  expect(screen.getByText('37.5')).toBeInTheDocument()
  expect(screen.getByText(/Line one/)).toBeInTheDocument()
  expect(screen.getAllByText('—').length).toBeGreaterThan(0)
})

it('edits the description in a textarea', () => {
  render(
    <Eb3FieldCard caseId="c1" group="job" title="Job details" fields={JOB_FIELDS} values={{ job_description: 'Cooks' }} />
  )
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  const box = screen.getByLabelText('Job description') as HTMLTextAreaElement
  expect(box.tagName).toBe('TEXTAREA')
  expect(box.value).toBe('Cooks')
})
