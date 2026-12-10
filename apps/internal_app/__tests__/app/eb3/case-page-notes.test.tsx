import { render, screen, within } from '@testing-library/react'
import Eb3CasePage from '@/app/(app)/eb3/[id]/page'

const NOTE = 'The client will be able to see this.'

jest.mock('next/link', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }))
jest.mock('next/navigation', () => ({ notFound: jest.fn() }))
jest.mock('@/i18n/server', () => {
  const { dictionaryFor } = jest.requireActual('@/i18n/dictionaries')
  return { getT: async () => dictionaryFor('en'), getLang: async () => 'en' }
})
jest.mock('@/actions/eb3', () => ({
  getEb3Case: jest.fn(async () => ({
    id: 'c1', path: 'vn_consular', visa_category: 'eb3', stage: 'screening', priority_date: null,
    client: null, milestones: [], dependents: [], payments: [], events: [], fee_total: null,
  })),
  getLatestBulletin: jest.fn(async () => null),
}))
jest.mock('@/actions/document-reminders', () => ({ getReminderPanel: jest.fn(async () => null) }))
jest.mock('@/actions/eb3-documents', () => ({ getEb3Documents: jest.fn(async () => ({ requests: [], categories: [] })) }))
jest.mock('@/components/eb3/Eb3Documents', () => ({ Eb3Documents: () => null }))
jest.mock('@/actions/eb3-messages', () => ({ getEb3Messages: jest.fn(async () => []) }))
jest.mock('@/components/eb3/Eb3Messages', () => ({ Eb3Messages: () => null }))
jest.mock('@/actions/views', () => ({ getIsFavorite: jest.fn(async () => false) }))
jest.mock('@/lib/auth/is-admin', () => ({ isCurrentUserAdmin: jest.fn(async () => false) }))
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn(async () => ({})) }))
jest.mock('@/lib/tasks/tasks-db', () => ({ listTasksFor: jest.fn(async () => []) }))
jest.mock('@/lib/tasks/dates', () => ({ todayInTexas: () => '2026-12-06' }))
jest.mock('@/lib/eb3/priority-date', () => ({ checkPriorityDate: () => ({}), describePd: () => '' }))
jest.mock('@/lib/search/format', () => ({ personName: () => '' }))
jest.mock('@/lib/eb3/list', () => ({ clientName: () => 'Client' }))
jest.mock('@/components/layout/PageHeader', () => ({ PageHeader: () => null }))
jest.mock('@/components/views/FavoriteButton', () => ({ FavoriteButton: () => null }))
jest.mock('@/components/eb3/Eb3CaseMenu', () => ({ Eb3CaseMenu: () => null }))
jest.mock('@/components/eb3/Eb3StageChip', () => ({ Eb3StageChip: () => null }))
jest.mock('@/components/eb3/Eb3StageMenu', () => ({ Eb3StageMenu: () => null }))
jest.mock('@/components/eb3/Eb3Timeline', () => ({ Eb3Timeline: () => null }))
jest.mock('@/components/eb3/PdBadge', () => ({ PdBadge: () => null }))
jest.mock('@/components/eb3/Eb3Dependents', () => ({ Eb3Dependents: () => null }))
jest.mock('@/components/eb3/Eb3FamilyRequests', () => ({ Eb3FamilyRequests: () => null }))
jest.mock('@/actions/eb3-family', () => ({ getEb3Family: jest.fn().mockResolvedValue({ principal: null, requests: [] }) }))
jest.mock('@/components/eb3/Eb3Milestones', () => ({ Eb3Milestones: () => null }))
jest.mock('@/components/eb3/Eb3Payments', () => ({ Eb3Payments: () => null }))
jest.mock('@/components/tasks/TasksPanel', () => ({ TasksPanel: () => null }))
jest.mock('@/components/search/RecordVisit', () => ({ RecordVisit: () => null }))
jest.mock('@/components/eb3/Eb3FieldCard', () => ({
  Eb3FieldCard: ({ group, note }: { group: string; note?: string }) => (
    <section data-testid={`card-${group}`}>{note ?? ''}</section>
  ),
}))

// Every group below has at least one column that portal_my_services() (migration 026) returns to the client.
const CLIENT_VISIBLE_GROUPS = ['dates', 'employer', 'job', 'perm', 'uscis', 'nvc', 'consular']

it.each(CLIENT_VISIBLE_GROUPS)('warns staff on the %s card that the client will see it', async (group) => {
  render(await Eb3CasePage({ params: Promise.resolve({ id: 'c1' }) }))
  expect(within(screen.getByTestId(`card-${group}`)).getByText(NOTE)).toBeInTheDocument()
})
