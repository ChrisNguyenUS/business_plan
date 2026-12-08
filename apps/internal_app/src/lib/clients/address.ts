// A client's current address, stored in the clients.address jsonb column.
// U.S. addresses keep the original keys (street, city, state, zip) and an
// empty country. An address abroad sets country; state then holds the
// province or region and zip the postal code, so older readers still work.

export interface ClientAddress {
  street: string
  city: string
  state: string
  zip: string
  country: string
}

const text = (formData: FormData, name: string) => {
  const value = formData.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

/** The address fields of the client form. Country is kept only when "outside the U.S." is ticked. */
export function readAddress(formData: FormData): ClientAddress {
  const abroad = formData.get('address_abroad') === 'on'
  return {
    street: text(formData, 'address_street'),
    city: text(formData, 'address_city'),
    state: text(formData, 'address_state'),
    zip: text(formData, 'address_zip'),
    country: abroad ? text(formData, 'address_country') : '',
  }
}

/** The country of an address abroad, or '' for a U.S. (or missing) address. */
export function addressCountry(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return ''
  const country = (raw as Record<string, unknown>).country
  return typeof country === 'string' ? country.trim() : ''
}

/** One line for display, e.g. "1-28 Kamimatsu-cho, Osaka, 530-0001, Japan"; null when empty. */
export function formatAddress(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null
  const a = raw as Record<string, unknown>
  const parts = [a.street, a.city, a.state, a.zip, a.country]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
  return parts.length ? parts.join(', ') : null
}
