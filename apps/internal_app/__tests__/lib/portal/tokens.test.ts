import { hashInviteToken, newInviteToken } from '@/lib/portal/tokens'

it('makes 43-character url-safe tokens that differ every time', () => {
  const a = newInviteToken()
  expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
  expect(newInviteToken()).not.toBe(a)
})

it('hashes like Postgres sha256(convert_to(token, UTF8)) in hex', () => {
  expect(hashInviteToken('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})
