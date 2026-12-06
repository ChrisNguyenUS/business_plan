import { escapeHtml } from '@/lib/html'

export type InviteKind = 'set_password' | 'claim'

export interface InviteEmail {
  subject: string
  html: string
  text: string
}

const BUTTON =
  'display:inline-block;padding:10px 18px;border-radius:8px;background:#1e293b;color:#ffffff;text-decoration:none;font-weight:600'

const COPY = {
  set_password: {
    subject: '[Manna] Tài khoản của bạn đã sẵn sàng / Your account is ready',
    vi: {
      line: 'Manna đã tạo tài khoản để bạn theo dõi tiến độ hồ sơ trên mannaos.com.',
      button: 'Đặt mật khẩu',
      expiry: 'Link chỉ dùng được một lần và hết hạn sau 24 giờ. Nếu hết hạn, hãy dùng "Quên mật khẩu" ở trang đăng nhập.',
    },
    en: {
      line: 'Manna created an account for you to follow your file on mannaos.com.',
      button: 'Set your password',
      expiry: 'The link works once and expires in 24 hours. If it has expired, use "Forgot password" on the sign-in page.',
    },
  },
  claim: {
    subject: '[Manna] Xem hồ sơ của bạn / See your file',
    vi: {
      line: 'Hồ sơ của bạn tại Manna đã có trên mannaos.com. Đăng nhập bằng tài khoản dùng email này để xem.',
      button: 'Xem hồ sơ',
      expiry: 'Link chỉ dùng được một lần và hết hạn sau 7 ngày.',
    },
    en: {
      line: 'Your Manna file is now on mannaos.com. Sign in with the account that uses this email to see it.',
      button: 'See your file',
      expiry: 'The link works once and expires in 7 days.',
    },
  },
} as const

/** Bilingual, Vietnamese first. Pure, so it is tested without a mail provider. */
export function renderInviteEmail(input: { kind: InviteKind; clientName: string; link: string }): InviteEmail {
  const c = COPY[input.kind]
  const name = input.clientName.replace(/[\r\n]+/g, ' ').trim()
  const vi = { hello: `Xin chào ${name},`, ...c.vi }
  const en = { hello: `Hello ${name},`, ...c.en }
  const footer = 'Trả lời email này nếu bạn có câu hỏi. / Reply to this email if you have questions.'
  const sign = 'Manna One Solution'
  const href = escapeHtml(input.link)

  const htmlSection = (s: typeof vi | typeof en) =>
    [
      `<p>${escapeHtml(s.hello)}</p>`,
      `<p>${escapeHtml(s.line)}</p>`,
      `<p><a href="${href}" style="${BUTTON}">${escapeHtml(s.button)}</a></p>`,
      `<p style="color:#6b7785;font-size:13px">${escapeHtml(s.expiry)}</p>`,
    ].join('\n')

  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1f2933;max-width:560px">',
    htmlSection(vi),
    '<hr style="border:none;border-top:1px solid #e1e8ed;margin:20px 0">',
    htmlSection(en),
    `<p style="color:#6b7785;font-size:13px;margin-top:24px">${escapeHtml(footer)}<br>${escapeHtml(sign)}</p>`,
    '</div>',
  ].join('\n')

  const textSection = (s: typeof vi | typeof en) => [s.hello, '', s.line, '', `${s.button}: ${input.link}`, '', s.expiry].join('\n')
  const text = [textSection(vi), '', '---', '', textSection(en), '', footer, sign].join('\n')

  return { subject: c.subject, html, text }
}
