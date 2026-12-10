import '@testing-library/jest-dom'
import { render, screen } from '@testing-library/react'
import { I18nProvider } from '@/i18n/client'
import { formatTimeAgo } from '@/i18n/format'
import { SelectionProvider, SelectAllCheckbox } from '@/components/bulk/selection'
import { ViewBar } from '@/components/ui/view-bar'

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), unstable_rethrow: () => {} }))
jest.mock('@/actions/views', () => ({ saveView: jest.fn(), renameSavedView: jest.fn(), deleteSavedView: jest.fn(), toggleFavorite: jest.fn() }))

describe('shared list pieces in Vietnamese', () => {
  it('translates the view bar and the select-all checkbox', () => {
    render(
      <I18nProvider lang="vi">
        <ViewBar
          views={[{ label: 'Tất cả', href: '/x', active: true }]}
          count={2}
          filters={[{ options: [{ label: 'A', href: '/x', active: true }, { label: 'B', href: '/y', active: false }] }]}
        />
        <SelectionProvider ids={['a']}>
          <SelectAllCheckbox />
        </SelectionProvider>
      </I18nProvider>
    )
    expect(screen.getByRole('button', { name: /Lọc/ })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Chọn tất cả các dòng' })).toBeInTheDocument()
  })

  it('formats relative time per language', () => {
    const now = new Date('2026-12-10T12:00:00')
    expect(formatTimeAgo('2026-12-10T11:55:00', 'vi', now)).toBe('5 phút trước')
    expect(formatTimeAgo('2026-12-10T11:55:00', 'en', now)).toBe('5m ago')
    expect(formatTimeAgo('2026-12-01T12:00:00', 'vi', now)).toBe('1 thg 12')
  })
})
