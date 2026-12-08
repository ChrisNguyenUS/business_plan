import { allowedProposals, buildRecordContext, MAX_CONTEXT_CHARS } from '@/lib/ai/chat-context'
import type { CasePeekData, ClientPeekData, Eb3PeekData, LeadPeekData } from '@/lib/peek/types'

const note = (i: number, body = `note ${i}`) => ({ id: `n${i}`, body, created_at: '2026-12-01T10:00:00Z', author_name: 'Staff' })

const client: ClientPeekData = {
  kind: 'client',
  id: 'c1',
  name: 'Tran, Lan',
  phone: '555-111-2222',
  email: null,
  aNumber: 'A123456789',
  dateOfBirth: '1985-03-04',
  address: '1 Main St, Dallas, TX',
  cases: [{ id: 'k1', status: 'filed', caseType: 'N-400' }],
  eb3: [{ id: 'e1', stage: 'intake' as never }],
  notes: Array.from({ length: 12 }, (_, i) => note(i)),
  legacyNotes: 'old text',
  tasks: [
    { id: 't1', title: 'Call Lan', due_on: '2026-12-10', done_at: null, record: null },
    { id: 't2', title: 'Done thing', due_on: null, done_at: '2026-12-01', record: null },
  ],
  today: '2026-12-08',
  starred: false,
  isAdmin: false,
}

it('summarises a client: fields, blanks, open tasks only, last 10 notes', () => {
  const text = buildRecordContext(client)
  expect(text).toContain('Tran, Lan')
  expect(text).toContain('Phone: 555-111-2222')
  expect(text).toContain('Email: (empty)')
  expect(text).toContain('A123456789')
  expect(text).toContain('N-400')
  expect(text).toContain('Call Lan')
  expect(text).not.toContain('Done thing')
  expect(text).toContain('note 0')
  expect(text).toContain('note 9')
  expect(text).not.toContain('note 10')
  expect(text).toContain('Today: 2026-12-08')
})

it('truncates long notes and caps the whole context', () => {
  const long = { ...client, notes: [note(1, 'x'.repeat(1000))] }
  expect(buildRecordContext(long)).not.toContain('x'.repeat(301))
  const huge = { ...client, legacyNotes: 'y'.repeat(50_000), address: 'z'.repeat(50_000) }
  expect(buildRecordContext(huge).length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS)
})

it('lists case forms with their ids so a receipt can be proposed', () => {
  const c: CasePeekData = {
    kind: 'case', id: 'k1', name: 'Tran, Lan', clientId: 'c1', status: 'filed', caseType: 'N-400',
    forms: [{ id: 'f1', formType: 'N-400', receipt: null }, { id: 'f2', formType: 'I-90', receipt: 'IOE0912345678' }],
    notes: [], legacyNotes: null, tasks: [], today: '2026-12-08', starred: false, isAdmin: true,
  }
  const text = buildRecordContext(c)
  expect(text).toContain('form_id=f1')
  expect(text).toContain('Receipt: IOE0912345678')
  expect(text).toContain('Status: filed')
})

it('summarises EB-3 with only the last 5 events and a lead with its stats', () => {
  const e: Eb3PeekData = {
    kind: 'eb3', id: 'e1', name: 'Nguyen, An', clientId: 'c1', stage: 'intake' as never, path: 'consular' as never,
    category: 'EB-3' as never, employer: 'Acme', priorityDate: null,
    events: Array.from({ length: 8 }, (_, i) => ({
      id: `v${i}`, kind: 'note' as const, from_stage: null, to_stage: null, body: `event ${i}`,
      client_visible: false, created_at: '2026-12-01', author_name: null,
    })),
    tasks: [], today: '2026-12-08', starred: false,
  }
  const text = buildRecordContext(e)
  expect(text).toContain('Employer: Acme')
  expect(text).toContain('event 4')
  expect(text).not.toContain('event 5')
  const lead: LeadPeekData = {
    kind: 'lead', id: 'l1', name: 'Lead One', email: 'a@b.co', signedUp: '2026-11-01', journeyStage: 'learning',
    score: 42, status: 'warm' as never, lastActive: '2026-12-01', hiddenAt: null, starred: false,
  }
  expect(buildRecordContext(lead)).toContain('Score: 42')
})

it('allows only the planned proposal types per record kind', () => {
  expect(allowedProposals('client')).toEqual({ fields: ['phone', 'email', 'a_number'], receipt: false, note: true, task: true })
  expect(allowedProposals('case')).toEqual({ fields: [], receipt: true, note: true, task: true })
  expect(allowedProposals('eb3')).toEqual({ fields: ['employer_name', 'priority_date'], receipt: false, note: false, task: true })
  expect(allowedProposals('lead')).toEqual({ fields: [], receipt: false, note: false, task: false })
})
