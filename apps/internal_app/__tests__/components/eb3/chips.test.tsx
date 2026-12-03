import { render, screen } from '@testing-library/react'
import { Eb3StageChip } from '@/components/eb3/Eb3StageChip'
import { PdBadge } from '@/components/eb3/PdBadge'

it('labels a stage', () => {
  render(<Eb3StageChip stage="waiting_pd" />)
  expect(screen.getByText('Waiting for priority date')).toBeInTheDocument()
})

it.each([
  [{ status: 'no_pd' } as const, 'No PD'],
  [{ status: 'no_bulletin' } as const, 'No bulletin'],
  [{ status: 'current', chart: 'final_action', bulletinMonth: '2026-12-01', cutoffDate: null } as const, 'Current'],
  [{ status: 'waiting', chart: 'final_action', bulletinMonth: '2026-12-01', cutoffDate: '2023-01-01' } as const, 'Waiting'],
  [{ status: 'unavailable', chart: 'final_action', bulletinMonth: '2026-12-01', cutoffDate: null } as const, 'Unavailable'],
])('badges %o as %s', (result, label) => {
  render(<PdBadge result={result} />)
  expect(screen.getByText(label)).toBeInTheDocument()
})
