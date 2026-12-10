import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import { I18nProvider } from '@/i18n/client'
import { MyTasks } from '@/components/tasks/MyTasks'
import { NotesPanel } from '@/components/notes/NotesPanel'
import { formatNoteTime } from '@/lib/notes/types'

jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }), unstable_rethrow: () => {} }))
jest.mock('@/actions/tasks', () => ({ addTask: jest.fn(), setTaskDone: jest.fn(), updateTask: jest.fn(), deleteTask: jest.fn() }))
jest.mock('@/actions/notes', () => ({ addNote: jest.fn(), deleteNote: jest.fn() }))

const task = { id: 't1', title: 'Gọi khách', due_on: '2026-12-01', done_at: null, record: null } as never

describe('tasks and notes in Vietnamese', () => {
  it('groups, dates and add row', () => {
    render(
      <I18nProvider lang="vi">
        <MyTasks tasks={[task]} today="2026-12-10" />
      </I18nProvider>
    )
    expect(screen.getByRole('region', { name: 'Việc của tôi' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Quá hạn' })).toBeInTheDocument()
    expect(screen.getByText('01/12/2026')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Thêm' })).toBeInTheDocument()
  })
  it('notes panel and time', () => {
    render(
      <I18nProvider lang="vi">
        <NotesPanel record={{ kind: 'client', id: 'c' }} notes={[]} legacy={null} isAdmin={false} />
      </I18nProvider>
    )
    expect(screen.getByText('Chưa có ghi chú nào.')).toBeInTheDocument()
    expect(formatNoteTime('2026-12-05T02:05:00Z', 'vi')).toBe('20:05, 04/12/2026')
  })
})
