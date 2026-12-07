import { render } from '@testing-library/react'
import { ClientForm } from '@/components/clients/ClientForm'

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('@/actions/clients', () => ({ createClient_: jest.fn(), updateClient: jest.fn() }))

describe('ClientForm preferred language', () => {
  it('offers none / Tiếng Việt / English and shows the saved value', () => {
    const { container } = render(<ClientForm defaultValues={{ preferred_language: 'en' }} clientId="c1" />)
    const select = container.querySelector('select[name="preferred_language"]') as HTMLSelectElement
    expect(select).not.toBeNull()
    expect([...select.options].map((o) => [o.value, o.textContent])).toEqual([
      ['', '—'],
      ['vi', 'Tiếng Việt'],
      ['en', 'English'],
    ])
    expect(select.value).toBe('en')
  })

  it('starts empty when the language was never chosen', () => {
    const { container } = render(<ClientForm defaultValues={{}} clientId="c1" />)
    expect((container.querySelector('select[name="preferred_language"]') as HTMLSelectElement).value).toBe('')
  })
})
