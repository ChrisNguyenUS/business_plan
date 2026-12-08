import { addressCountry, formatAddress, readAddress } from '@/lib/clients/address'

function form(fields: Record<string, string>) {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

describe('readAddress', () => {
  it('keeps a U.S. address with no country', () => {
    expect(
      readAddress(form({ address_street: '1 Main St', address_city: 'Houston', address_state: 'TX', address_zip: '77001', address_country: 'Japan' }))
    ).toEqual({ street: '1 Main St', city: 'Houston', state: 'TX', zip: '77001', country: '' })
  })

  it('keeps the country when the address is abroad', () => {
    expect(
      readAddress(form({ address_abroad: 'on', address_street: 'Room 202', address_city: 'Osaka', address_state: 'Osaka', address_zip: '530-0001', address_country: ' Japan ' }))
    ).toEqual({ street: 'Room 202', city: 'Osaka', state: 'Osaka', zip: '530-0001', country: 'Japan' })
  })
})

describe('formatAddress', () => {
  it('joins the parts and adds the country', () => {
    expect(formatAddress({ street: 'Room 202', city: 'Osaka', state: '', zip: '530-0001', country: 'Japan' })).toBe(
      'Room 202, Osaka, 530-0001, Japan'
    )
  })

  it('reads older U.S. rows without a country', () => {
    expect(formatAddress({ street: '1 Main St', city: 'Houston', state: 'TX', zip: '77001' })).toBe('1 Main St, Houston, TX, 77001')
  })

  it('is null when empty or missing', () => {
    expect(formatAddress({ street: '', city: '' })).toBeNull()
    expect(formatAddress(null)).toBeNull()
  })
})

describe('addressCountry', () => {
  it('is empty for U.S. and missing addresses', () => {
    expect(addressCountry({ street: '1 Main St' })).toBe('')
    expect(addressCountry(null)).toBe('')
    expect(addressCountry({ country: 'Japan' })).toBe('Japan')
  })
})
