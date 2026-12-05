import { render, screen } from '@testing-library/react'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { ClientPeek } from '@/components/peek/ClientPeek'
import { CasePeek } from '@/components/peek/CasePeek'
import { Eb3Peek } from '@/components/peek/Eb3Peek'
import { LeadPeek } from '@/components/peek/LeadPeek'
import type { CasePeekData, ClientPeekData, Eb3PeekData, LeadPeekData } from '@/lib/peek/types'

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }), unstable_rethrow: () => {} }))
jest.mock('@/actions/inline', () => ({}))
jest.mock('@/actions/tasks', () => ({}))
jest.mock('@/actions/notes', () => ({}))
jest.mock('@/actions/views', () => ({ toggleFavorite: jest.fn() }))

const A = '11111111-1111-4111-8111-111111111111'
const C = '22222222-2222-4222-8222-222222222222'

function inSheet(node: React.ReactNode) {
  return render(
    <Sheet open>
      <SheetContent aria-describedby={undefined}>{node}</SheetContent>
    </Sheet>
  )
}

const common = { tasks: [], today: '2026-12-05', starred: false }

it('client panel edits phone, email and A-Number and shows tasks and notes', () => {
  const data: ClientPeekData = {
    ...common,
    kind: 'client',
    id: A,
    name: 'Doe, John',
    phone: null,
    email: null,
    aNumber: 'A123456038',
    dateOfBirth: '1943-04-16',
    address: '123 Main Street, Houston, Tx, 77083',
    cases: [{ id: C, status: 'active', caseType: 'N400' }],
    eb3: [],
    notes: [],
    legacyNotes: 'thử nghiệm',
    isAdmin: true,
  }
  inSheet(<ClientPeek data={data} />)
  for (const name of ['Edit Phone', 'Edit Email', 'Edit A-Number']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
  expect(screen.getByText('04/16/1943')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /N400/ })).toHaveAttribute('href', `/cases/${C}`)
  expect(screen.getByRole('region', { name: 'Tasks' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Notes' })).toBeInTheDocument()
  expect(screen.getByText('thử nghiệm')).toBeInTheDocument()
})

it('case panel edits status and receipt numbers', () => {
  const data: CasePeekData = {
    ...common,
    kind: 'case',
    id: C,
    name: 'Doe, John',
    clientId: A,
    status: 'active',
    caseType: 'N400',
    forms: [{ id: 'f1', formType: 'n400', receipt: null }],
    notes: [],
    legacyNotes: null,
    isAdmin: false,
  }
  inSheet(<CasePeek data={data} />)
  expect(screen.getByRole('button', { name: 'Change status' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Edit receipt numbers' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Doe, John' })).toHaveAttribute('href', `/clients/${A}`)
})

it('EB-3 panel edits stage, employer and priority date and lists recent activity', () => {
  const data: Eb3PeekData = {
    ...common,
    kind: 'eb3',
    id: C,
    name: 'Doe, John',
    clientId: A,
    stage: 'screening',
    path: 'vn_consular',
    category: 'EB3',
    employer: null,
    priorityDate: null,
    events: [
      { id: 'e1', kind: 'note', from_stage: null, to_stage: null, body: 'Called employer', client_visible: false, created_at: '2026-12-04T15:00:00Z', author_name: null },
    ],
  }
  inSheet(<Eb3Peek data={data} />)
  expect(screen.getByRole('button', { name: 'Change stage' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Edit Employer' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Edit Priority date' })).toBeInTheDocument()
  expect(screen.getByText('Called employer')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'See all' })).toHaveAttribute('href', `/eb3/${C}`)
})

it('lead panel is read only', () => {
  const data: LeadPeekData = {
    kind: 'lead',
    id: A,
    name: 'Jane Roe',
    email: 'jane@x.com',
    signedUp: '2026-11-01T10:00:00Z',
    journeyStage: null,
    score: 42,
    status: 'warm',
    lastActive: '2026-12-01',
    hiddenAt: null,
    starred: false,
  }
  inSheet(<LeadPeek data={data} />)
  expect(screen.getByRole('heading', { name: 'Jane Roe' })).toBeInTheDocument()
  expect(screen.getByText('11/01/2026')).toBeInTheDocument()
  expect(screen.queryAllByRole('button', { name: /^(Edit|Change)/ })).toHaveLength(0)
})
