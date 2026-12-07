// apps/internal_app/__tests__/lib/eb3/message-email.test.ts
import { MESSAGE_EMAIL_SUBJECT, renderMessageEmail } from '@/lib/eb3/message-email'

describe('renderMessageEmail', () => {
  const email = renderMessageEmail({ clientName: 'Lan <b>Tran</b>\r\nBcc: x', origin: 'https://mannaos.com' })

  it('uses the fixed bilingual subject', () => {
    expect(email.subject).toBe('Bạn có tin nhắn mới từ Manna / New message from Manna')
    expect(MESSAGE_EMAIL_SUBJECT).toBe(email.subject)
  })

  it('puts Vietnamese first and links both portal languages', () => {
    expect(email.text.indexOf('Xin chào')).toBeLessThan(email.text.indexOf('Hello'))
    expect(email.html).toContain('https://mannaos.com/vi/portal/messages')
    expect(email.html).toContain('https://mannaos.com/en/portal/messages')
    expect(email.text).toContain('https://mannaos.com/vi/portal/messages')
  })

  it('escapes the name and keeps it on one line', () => {
    expect(email.html).toContain('Lan &lt;b&gt;Tran&lt;/b&gt; Bcc: x')
    expect(email.html).not.toContain('<b>Tran</b>')
    expect(email.text).not.toMatch(/Tran<\/b>\r?\n/)
  })

  it('never carries message text (it only takes a name and an origin)', () => {
    expect(Object.keys(renderMessageEmail({ clientName: 'A', origin: 'https://x.test' }))).toEqual(['subject', 'html', 'text'])
    expect(email.text).toContain('not included')
  })

  it('links to the given portal path in both languages', () => {
    const e = renderMessageEmail({ clientName: 'A', origin: 'https://x.test', path: '/portal/services/j1' })
    expect(e.text).toContain('https://x.test/vi/portal/services/j1')
    expect(e.text).toContain('https://x.test/en/portal/services/j1')
    expect(e.html).toContain('https://x.test/en/portal/services/j1')
  })
})
