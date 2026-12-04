import { fireEvent, render, screen } from '@testing-library/react'
import { User } from 'lucide-react'
import { SelectionProvider, useSelection } from '@/components/bulk/selection'
import { DataRow, DataSelectCell, DataTable } from '@/components/ui/data-table'

function Picked() {
  const { selected } = useSelection()
  return <p data-testid="picked">{[...selected].join(',')}</p>
}

function Table({ ids }: { ids: string[] }) {
  return (
    <SelectionProvider ids={ids}>
      <DataTable selectable columns={[{ key: 'name', label: 'Name', icon: User }]}>
        {ids.map((id) => (
          <DataRow key={id}>
            <DataSelectCell id={id} label={`Row ${id}`} />
          </DataRow>
        ))}
      </DataTable>
      <Picked />
    </SelectionProvider>
  )
}

const box = (name: string) => screen.getByRole('checkbox', { name })
const picked = () => screen.getByTestId('picked').textContent

it('ticks one row and shows the header as partly selected', () => {
  render(<Table ids={['a', 'b']} />)
  fireEvent.click(box('Select Row a'))
  expect(picked()).toBe('a')
  expect(box('Select Row a')).toHaveAttribute('aria-checked', 'true')
  expect(box('Select all rows')).toHaveAttribute('aria-checked', 'mixed')
})

it('select all ticks every row on screen, then clears them', () => {
  render(<Table ids={['a', 'b']} />)
  fireEvent.click(box('Select Row a'))
  fireEvent.click(box('Select all rows'))
  expect(picked()).toBe('a,b')
  expect(box('Select all rows')).toHaveAttribute('aria-checked', 'true')
  fireEvent.click(box('Select all rows'))
  expect(picked()).toBe('')
  expect(box('Select all rows')).toHaveAttribute('aria-checked', 'false')
})

it('forgets rows that are no longer on screen', () => {
  const { rerender } = render(<Table ids={['a', 'b']} />)
  fireEvent.click(box('Select all rows'))
  rerender(<Table ids={['b']} />)
  expect(picked()).toBe('b')
  expect(box('Select all rows')).toHaveAttribute('aria-checked', 'true')
})

it('adds no checkbox column unless the table is selectable', () => {
  render(
    <DataTable columns={[{ key: 'name', label: 'Name', icon: User }]}>
      <DataRow />
    </DataTable>
  )
  expect(screen.queryByRole('checkbox')).toBeNull()
})
