import { renderInviteEmail } from '@/lib/portal/invite-email'

const link = 'https://mannaos.com/vi/portal/claim?token=abc&x=1'

it('asks a new client to set a password, Vietnamese first', () => {
  const e = renderInviteEmail({ kind: 'set_password', clientName: 'John Doe', link })
  expect(e.subject).toBe('[Manna] Tài khoản của bạn đã sẵn sàng / Your account is ready')
  expect(e.text.indexOf('Đặt mật khẩu')).toBeLessThan(e.text.indexOf('Set your password'))
  expect(e.text).toContain(link)
  expect(e.text).toContain('24')
})

it('asks an existing account to open its file', () => {
  const e = renderInviteEmail({ kind: 'claim', clientName: 'John', link })
  expect(e.subject).toBe('[Manna] Xem hồ sơ của bạn / See your file')
  expect(e.text).toContain('7')
})

it('never contains a password and escapes what a person typed', () => {
  const e = renderInviteEmail({ kind: 'claim', clientName: '<b>x</b>', link })
  expect(e.html).toContain('&lt;b&gt;x&lt;/b&gt;')
  expect(e.html).toContain('href="https://mannaos.com/vi/portal/claim?token=abc&amp;x=1"')
  expect(`${e.html}${e.text}`.toLowerCase()).not.toMatch(/password:|mật khẩu:/)
})
