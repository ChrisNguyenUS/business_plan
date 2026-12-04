import { act, fireEvent, render, screen } from '@testing-library/react'
import { FavoriteButton } from '@/components/views/FavoriteButton'
import { toggleFavorite } from '@/actions/views'

jest.mock('@/actions/views', () => ({ toggleFavorite: jest.fn() }))
beforeEach(() => jest.clearAllMocks())

it('turns on at once and saves', async () => {
  ;(toggleFavorite as jest.Mock).mockResolvedValue({ ok: true, value: null })
  render(<FavoriteButton kind="client" target="c1" initial={false} />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Add to favorites' })))
  expect(toggleFavorite).toHaveBeenCalledWith('client', 'c1', true)
  expect(screen.getByRole('button', { name: 'Remove from favorites' })).toHaveAttribute('aria-pressed', 'true')
})

it('is locked while saving, so a double click sends one request', async () => {
  let finish: (v: unknown) => void = () => {}
  ;(toggleFavorite as jest.Mock).mockReturnValue(new Promise((resolve) => (finish = resolve)))
  render(<FavoriteButton kind="lead" target="l1" initial={false} />)
  const button = screen.getByRole('button')
  fireEvent.click(button)
  fireEvent.click(button)
  expect(button).toBeDisabled()
  expect(toggleFavorite).toHaveBeenCalledTimes(1)
  await act(async () => finish({ ok: true, value: null }))
})

it('goes back and says so when saving fails', async () => {
  ;(toggleFavorite as jest.Mock).mockResolvedValue({ ok: false, error: 'Could not update favorites.' })
  render(<FavoriteButton kind="case" target="k1" initial />)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Remove from favorites' })))
  expect(screen.getByRole('button', { name: 'Remove from favorites' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('alert')).toHaveTextContent('Could not update favorites.')
})
