import { parsePassportNumber } from './validation'

/** Principal applicant identity fields from the client form (shown to EB-3 clients as last 4 + expiry). */
export function readClientIdentity(formData: FormData): {
  citizenship_country: string | null
  passport_number: string | null
  passport_expires_on: string | null
} {
  const get = (name: string) => {
    const v = formData.get(name)
    return typeof v === 'string' ? v : ''
  }
  const passport = parsePassportNumber(get('passport_number'))
  if (!passport.ok) throw new Error(passport.error)
  const citizenship = get('citizenship_country').trim()
  const expires = get('passport_expires_on').trim()
  return {
    citizenship_country: citizenship === '' ? null : citizenship.slice(0, 80),
    passport_number: passport.value,
    passport_expires_on: expires === '' ? null : expires,
  }
}
