import { render, screen } from '@testing-library/react'
import { ClientForm } from '@/components/clients/ClientForm'
import { readClientIdentity } from '@/lib/eb3/client-identity'

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('@/actions/clients', () => ({ createClient_: jest.fn(), updateClient: jest.fn() }))

const fd = (values: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(values)) f.set(k, v)
  return f
}

describe('readClientIdentity', () => {
  it('normalises the passport and turns blanks into null', () => {
    expect(readClientIdentity(fd({ citizenship_country: ' Vietnam ', passport_number: 'c 123-4567', passport_expires_on: '2030-01-01' })))
      .toEqual({ citizenship_country: 'Vietnam', passport_number: 'C1234567', passport_expires_on: '2030-01-01' })
    expect(readClientIdentity(fd({ citizenship_country: '', passport_number: ' ', passport_expires_on: '' })))
      .toEqual({ citizenship_country: null, passport_number: null, passport_expires_on: null })
  })

  it('refuses a bad passport number with a readable message', () => {
    expect(() => readClientIdentity(fd({ passport_number: 'C12' }))).toThrow('Passport number must be 5 to 20 letters or digits.')
  })
})

describe('ClientForm passport fields', () => {
  it('shows citizenship, passport number and expiry with the portal hint', () => {
    render(<ClientForm defaultValues={{ citizenship_country: 'Vietnam', passport_number: 'C1234567', passport_expires_on: '2030-01-01' }} clientId="c1" />)
    expect((screen.getByLabelText('Citizenship') as HTMLInputElement).value).toBe('Vietnam')
    expect((screen.getByLabelText('Passport Number') as HTMLInputElement).value).toBe('C1234567')
    expect((screen.getByLabelText('Passport Expiry') as HTMLInputElement).value).toBe('2030-01-01')
    expect(screen.getByText('EB-3 clients see only the last 4 characters and the expiry date.')).toBeInTheDocument()
  })

  it('uses a pattern that counts only letters and digits, 5 to 20, and compiles under the v flag', () => {
    render(<ClientForm defaultValues={{}} clientId="c1" />)
    const input = screen.getByLabelText('Passport Number') as HTMLInputElement
    expect(input.getAttribute('title')).toBe('5 to 20 letters or digits')
    const re = new RegExp(`^(?:${input.getAttribute('pattern')})$`, 'v')
    expect(re.test('c 123 4567')).toBe(true)
    expect(re.test('C-1234567')).toBe(true)
    expect(re.test('AB-12')).toBe(false)
    expect(re.test('1'.repeat(21))).toBe(false)
  })
})
