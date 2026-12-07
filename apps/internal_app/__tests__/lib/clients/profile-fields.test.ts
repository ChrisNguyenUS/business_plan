import { clientPhoneNote, readPreferredLanguage } from '@/lib/clients/profile-fields'

const fd = (values: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(values)) f.set(k, v)
  return f
}

describe('readPreferredLanguage', () => {
  it('keeps vi or en and turns anything else into null', () => {
    expect(readPreferredLanguage(fd({ preferred_language: 'vi' }))).toBe('vi')
    expect(readPreferredLanguage(fd({ preferred_language: 'en' }))).toBe('en')
    expect(readPreferredLanguage(fd({ preferred_language: '' }))).toBeNull()
    expect(readPreferredLanguage(fd({ preferred_language: 'fr' }))).toBeNull()
    expect(readPreferredLanguage(fd({}))).toBeNull()
  })
})

describe('clientPhoneNote', () => {
  it('says when the client changed the phone, in Texas time', () => {
    // 03:00 UTC on Dec 7 is still Dec 6 in Texas.
    expect(clientPhoneNote('2026-12-07T03:00:00Z')).toBe('Updated by the client on Dec 6, 2026')
  })

  it('is empty when the client never changed it', () => {
    expect(clientPhoneNote(null)).toBeNull()
    expect(clientPhoneNote(undefined)).toBeNull()
    expect(clientPhoneNote('not a date')).toBeNull()
  })
})
