// apps/internal_app/src/lib/eb3/message-email.ts
import { escapeHtml } from '@/lib/html'

export const MESSAGE_EMAIL_SUBJECT = 'Bạn có tin nhắn mới từ Manna / New message from Manna'

const BUTTON =
  'display:inline-block;padding:10px 18px;border-radius:8px;background:#1e293b;color:#ffffff;text-decoration:none;font-weight:600'

/** Bilingual, Vietnamese first. Never carries the message itself, only a link to read it. */
export function renderMessageEmail(input: { clientName: string; origin: string; path?: string }): { subject: string; html: string; text: string } {
  const path = input.path ?? '/portal/messages'
  const name = input.clientName.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
  const vi = {
    hello: `Xin chào ${name},`,
    line: 'Manna vừa gửi cho bạn một tin nhắn mới trong trang hồ sơ trên mannaos.com.',
    button: 'Xem tin nhắn',
    link: `${input.origin}/vi${path}`,
  }
  const en = {
    hello: `Hello ${name},`,
    line: 'Manna sent you a new message in your portal on mannaos.com.',
    button: 'Read the message',
    link: `${input.origin}/en${path}`,
  }
  const privacy =
    'Vì lý do bảo mật, nội dung tin nhắn không có trong email này. / For your privacy, the message itself is not included in this email.'
  const sign = 'Manna One Solution'

  const htmlSection = (s: typeof vi) =>
    [
      `<p>${escapeHtml(s.hello)}</p>`,
      `<p>${escapeHtml(s.line)}</p>`,
      `<p><a href="${escapeHtml(s.link)}" style="${BUTTON}">${escapeHtml(s.button)}</a></p>`,
    ].join('\n')

  const html = [
    htmlSection(vi),
    '<hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0" />',
    htmlSection(en),
    `<p style="color:#6b7785;font-size:13px">${escapeHtml(privacy)}</p>`,
    `<p>${escapeHtml(sign)}</p>`,
  ].join('\n')

  const textSection = (s: typeof vi) => [s.hello, s.line, `${s.button}: ${s.link}`].join('\n')
  const text = [textSection(vi), '', '---', '', textSection(en), '', privacy, '', sign].join('\n')

  return { subject: MESSAGE_EMAIL_SUBJECT, html, text }
}
