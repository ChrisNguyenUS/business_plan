import { render, screen } from '@testing-library/react'
import { I18nProvider } from '@/i18n/client'
import { SearchButton } from '@/components/search/SearchButton'
import { buildCommands, filterCommands } from '@/lib/search/commands'
import { buildNav } from '@/components/layout/nav-config'
import { vi } from '@/i18n/vi'

jest.mock('@/actions/search', () => ({ searchRecords: jest.fn() }))

describe('shell in Vietnamese', () => {
  it('translates the search button', () => {
    render(
      <I18nProvider lang="vi">
        <SearchButton />
      </I18nProvider>
    )
    expect(screen.getByText('Tìm kiếm…')).toBeInTheDocument()
  })
  it('builds the menu and commands from the Vietnamese dictionary', () => {
    const nav = buildNav({ isAdmin: true, pendingDeletions: 0, labels: vi.nav })
    expect(nav.flatMap((g) => g.items.map((i) => i.label))).toContain('Khách hàng')
    const commands = buildCommands({ isAdmin: false, t: vi })
    expect(commands.map((c) => c.label)).toContain('Khách hàng mới')
    // typing without diacritics still finds them
    expect(filterCommands(commands, 'khach hang moi').map((c) => c.id)).toContain('new-client')
  })
})

describe('AI card labels in Vietnamese', () => {
  it('resolve by key, so server-side English labels are only a fallback', () => {
    expect(vi.ai.fields.date_of_birth).toBe('Ngày sinh')
    expect(vi.ai.titles.create_client).toBe('Khách hàng mới')
    expect(vi.ai.card.checkDate('4 thg 3, 1990')).toContain('4 thg 3, 1990')
  })
})
