import { render, screen } from '@testing-library/react'
import { User } from 'lucide-react'
import { ViewBar } from '@/components/ui/view-bar'
import { DataCell, DataRow, DataTable } from '@/components/ui/data-table'
import { DateCell, NameCell } from '@/components/ui/cells'

// ViewBar renders the client ViewMenu, which uses the router and the view actions.
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), unstable_rethrow: () => {} }))
jest.mock('@/actions/views', () => ({
  saveView: jest.fn(),
  renameSavedView: jest.fn(),
  deleteSavedView: jest.fn(),
  toggleFavorite: jest.fn(),
}))

describe('ViewBar', () => {
  const views = [
    { label: 'All Cases', href: '/cases', active: false },
    { label: 'Submitted', href: '/cases?status=submitted', active: true },
  ]

  it('shows the active view and the row count on the trigger', () => {
    render(<ViewBar views={views} count={7} />)
    expect(screen.getByRole('button', { name: /Submitted/ })).toHaveTextContent('· 7')
  })

  it('falls back to the first view when none is active', () => {
    render(<ViewBar views={views.map((v) => ({ ...v, active: false }))} count={0} />)
    expect(screen.getByRole('button', { name: /All Cases/ })).toBeInTheDocument()
  })

  it('keeps other filters as hidden inputs and skips empty ones', () => {
    const { container } = render(
      <ViewBar
        views={views}
        count={1}
        search={{ name: 'q', placeholder: 'Search', defaultValue: 'nguyen', keep: { status: 'hot', hidden: undefined }, clearHref: '/leads?status=hot' }}
      />
    )
    const hidden = Array.from(container.querySelectorAll('input[type="hidden"]')).map((i) => [
      i.getAttribute('name'),
      i.getAttribute('value'),
    ])
    expect(hidden).toEqual([['status', 'hot']])
    expect(screen.getByRole('textbox', { name: 'Search' })).toHaveValue('nguyen')
    expect(screen.getByRole('link', { name: 'Clear search' })).toHaveAttribute('href', '/leads?status=hot')
  })

  it('hides the clear link when no search is active', () => {
    render(<ViewBar views={views} count={1} search={{ name: 'q', placeholder: 'Search', clearHref: '/clients' }} />)
    expect(screen.queryByRole('link', { name: 'Clear search' })).toBeNull()
  })
})

describe('DataTable', () => {
  it('renders column headers, rows and the footer', () => {
    render(
      <DataTable columns={[{ key: 'client', label: 'Client', icon: User }]} footer="1 client">
        <DataRow>
          <DataCell>
            <NameCell href="/clients/1" initials="AN" name="Nguyen, An" sub="A# 1" />
          </DataCell>
        </DataRow>
      </DataTable>
    )
    expect(screen.getByRole('columnheader', { name: 'Client' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Nguyen, An/ })).toHaveAttribute('href', '/clients/1')
    expect(screen.getByText('1 client')).toBeInTheDocument()
  })
})

describe('DateCell', () => {
  it('shows a dash when there is no date', () => {
    render(<DateCell value={null} />)
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})

describe('DataCell truncation', () => {
  // max-width on a <td> is ignored by auto-layout tables; the truncating box must be a block inside the cell.
  it('wraps its content in a truncating block and passes title through to it', () => {
    render(
      <table>
        <tbody>
          <tr>
            <DataCell title="a-very-long-email@example.com">a-very-long-email@example.com</DataCell>
          </tr>
        </tbody>
      </table>
    )
    const cell = screen.getByRole('cell')
    const box = cell.firstElementChild as HTMLElement
    expect(box).toHaveClass('truncate')
    expect(box).toHaveAttribute('title', 'a-very-long-email@example.com')
    expect(cell).not.toHaveClass('truncate')
  })
})
