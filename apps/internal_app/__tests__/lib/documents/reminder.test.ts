import {
  formatDue,
  outstanding,
  parseReminderInput,
  reminderPortalUrl,
  renderReminderDraft,
  renderReminderEmail,
  type ReminderItem,
  type ReminderSourceRequest,
} from '@/lib/documents/reminder'

const req = (over: Partial<ReminderSourceRequest>): ReminderSourceRequest => ({
  direction: 'to_client', status: 'required', title_en: 'Passport', title_vi: null, due_on: null, review_note: null,
  created_at: '2026-12-01T00:00:00Z', dependent_id: null, ...over,
})
const item = (over: Partial<ReminderItem>): ReminderItem => ({ titleEn: 'Passport', titleVi: null, person: null, dueOn: null, fix: null, ...over })

describe('outstanding', () => {
  it('keeps only what the client still owes, soonest due first, undated last', () => {
    const items = outstanding(
      [
        req({ title_en: 'Undated old', created_at: '2026-11-01T00:00:00Z' }),
        req({ title_en: 'Uploaded', status: 'uploaded' }),
        req({ title_en: 'Approved', status: 'approved' }),
        req({ title_en: 'Not needed', status: 'not_applicable' }),
        req({ title_en: 'From Manna', direction: 'from_manna' }),
        req({ title_en: 'Late', due_on: '2026-12-20' }),
        req({ title_en: 'Soon', due_on: '2026-12-10', status: 'action_required', review_note: '  Too blurry \n please rescan ' }),
        req({ title_en: 'Undated new', created_at: '2026-12-05T00:00:00Z' }),
      ]
    )
    expect(items.map((i) => i.titleEn)).toEqual(['Soon', 'Late', 'Undated old', 'Undated new'])
    expect(items[0].fix).toBe('Too blurry \n please rescan')
    expect(items[1].fix).toBeNull()
  })

  it('names the dependent and ignores a review note unless changes are needed', () => {
    const people = new Map([['d1', 'Lan Nguyen']])
    const [a, b] = outstanding(
      [req({ dependent_id: 'd1', review_note: 'old note' }), req({ dependent_id: 'gone', status: 'action_required', review_note: '   ' })],
      people
    )
    expect(a).toEqual({ titleEn: 'Passport', titleVi: null, person: 'Lan Nguyen', dueOn: null, fix: null })
    expect(b.person).toBeNull()
    expect(b.fix).toBeNull()
  })
})

describe('formatDue', () => {
  it('writes the date the way each language reads it', () => {
    expect(formatDue('2026-12-05', 'vi')).toBe('05/12/2026')
    expect(formatDue('2026-12-05', 'en')).toBe('Dec 5, 2026')
  })
})

describe('renderReminderDraft', () => {
  const items = [
    item({ titleEn: 'Passport', titleVi: 'Hộ chiếu', person: 'Lan Nguyen', dueOn: '2026-12-20', fix: 'Too blurry\nplease rescan' }),
    item({ titleEn: 'Lease' }),
  ]

  it('writes a Vietnamese EB-3 draft', () => {
    const d = renderReminderDraft({ kind: 'eb3', language: 'vi', clientName: 'An Tran', serviceEn: null, serviceVi: null, items })
    expect(d.subject).toBe('[Manna] Giấy tờ cần nộp — hồ sơ EB-3')
    expect(d.body).toBe(
      [
        'Xin chào An Tran,',
        'Manna cần bạn nộp các giấy tờ sau cho hồ sơ EB-3 của bạn:',
        '- Hộ chiếu (Lan Nguyen) — hạn 20/12/2026\n  Cần sửa: Too blurry please rescan\n- Lease',
        'Bạn có thể tải giấy tờ lên trong portal khách hàng của Manna (nút bên dưới). Nếu có câu hỏi, bạn chỉ cần trả lời email này.',
        'Manna One Solution',
      ].join('\n\n')
    )
  })

  it('writes an English service draft', () => {
    const d = renderReminderDraft({ kind: 'job', language: 'en', clientName: 'An Tran', serviceEn: 'Texas LLC', serviceVi: 'LLC Texas', items })
    expect(d.subject).toBe('[Manna] Documents we need — Texas LLC')
    expect(d.body).toContain('Hello An Tran,')
    expect(d.body).toContain('Manna needs the following documents for your "Texas LLC" service:')
    expect(d.body).toContain('- Passport (Lan Nguyen) — due Dec 20, 2026\n  Needs changes: Too blurry please rescan\n- Lease')
    expect(d.body).toContain('You can upload them in your Manna client portal (button below). If you have questions, just reply to this email.')
  })

  it('uses the Vietnamese service title for a Vietnamese service draft', () => {
    const d = renderReminderDraft({ kind: 'job', language: 'vi', clientName: 'An', serviceEn: 'Texas LLC', serviceVi: 'LLC Texas', items })
    expect(d.subject).toBe('[Manna] Giấy tờ cần nộp — LLC Texas')
    expect(d.body).toContain('Manna cần bạn nộp các giấy tờ sau cho dịch vụ "LLC Texas":')
  })

  it('falls back when names are missing', () => {
    const vi = renderReminderDraft({ kind: 'job', language: 'vi', clientName: '  ', serviceEn: null, serviceVi: null, items })
    const en = renderReminderDraft({ kind: 'job', language: 'en', clientName: '', serviceEn: null, serviceVi: null, items })
    expect(vi.body.startsWith('Xin chào,\n\n')).toBe(true)
    expect(vi.subject).toBe('[Manna] Giấy tờ cần nộp — dịch vụ của bạn')
    expect(en.body.startsWith('Hello,\n\n')).toBe(true)
    expect(en.subject).toBe('[Manna] Documents we need — your service')
    expect(vi.body + en.body + vi.subject + en.subject).not.toMatch(/null|undefined/)
  })

  it('keeps the subject on one line and within 200', () => {
    const d = renderReminderDraft({ kind: 'job', language: 'en', clientName: 'A', serviceEn: `Long\nname ${'x'.repeat(300)}`, serviceVi: null, items })
    expect(d.subject).not.toMatch(/[\r\n]/)
    expect(d.subject.length).toBeLessThanOrEqual(200)
    expect(parseReminderInput({ language: 'en', subject: d.subject, body: d.body }).ok).toBe(true)
  })
})

describe('renderReminderEmail', () => {
  it('escapes everything in the HTML and keeps the text as typed', () => {
    const e = renderReminderEmail({
      subject: 'Docs\r\nnow',
      body: 'Hello <b>An</b> & "co"\n- <script>x</script>\n\nManna',
      language: 'en',
      portalUrl: 'https://mannaos.com/en/portal/documents?a="b"',
    })
    expect(e.subject).toBe('Docs now')
    expect(e.html).not.toContain('<script>')
    expect(e.html).not.toContain('<b>An</b>')
    expect(e.html).toContain('Hello &lt;b&gt;An&lt;/b&gt; &amp; &quot;co&quot;<br>- &lt;script&gt;x&lt;/script&gt;')
    expect(e.html).toContain('href="https://mannaos.com/en/portal/documents?a=&quot;b&quot;"')
    expect(e.html).toContain('>Open the portal</a>')
    expect(e.text).toBe('Hello <b>An</b> & "co"\n- <script>x</script>\n\nManna\n\nOpen the portal: https://mannaos.com/en/portal/documents?a="b"')
  })

  it('labels the button in Vietnamese', () => {
    const e = renderReminderEmail({ subject: 's', body: 'b', language: 'vi', portalUrl: 'https://x' })
    expect(e.html).toContain('>Mở portal</a>')
    expect(e.text).toBe('b\n\nMở portal: https://x')
  })
})

describe('reminderPortalUrl', () => {
  it('points at the documents page or the service page in the chosen language', () => {
    expect(reminderPortalUrl('https://mannaos.com', 'eb3', 'c1', 'vi')).toBe('https://mannaos.com/vi/portal/documents')
    expect(reminderPortalUrl('https://mannaos.com', 'job', 'j1', 'en')).toBe('https://mannaos.com/en/portal/services/j1')
  })
})

describe('parseReminderInput', () => {
  it('trims and accepts a good reminder', () => {
    expect(parseReminderInput({ language: 'vi', subject: '  Hi  ', body: '  Body  ' })).toEqual({
      ok: true,
      value: { language: 'vi', subject: 'Hi', body: 'Body' },
    })
  })

  it('refuses a bad language, an empty or long subject, an empty or long body', () => {
    expect(parseReminderInput({ language: 'fr', subject: 's', body: 'b' })).toEqual({ ok: false, error: 'Choose Vietnamese or English.' })
    expect(parseReminderInput(null)).toEqual({ ok: false, error: 'Choose Vietnamese or English.' })
    expect(parseReminderInput({ language: 'en', subject: '   ', body: 'b' })).toEqual({ ok: false, error: 'Write a subject (up to 200 characters).' })
    expect(parseReminderInput({ language: 'en', subject: 'x'.repeat(201), body: 'b' }).ok).toBe(false)
    expect(parseReminderInput({ language: 'en', subject: 's', body: ' ' })).toEqual({ ok: false, error: 'Write the email (up to 10,000 characters).' })
    expect(parseReminderInput({ language: 'en', subject: 's', body: 'x'.repeat(10001) }).ok).toBe(false)
    expect(parseReminderInput({ language: 'en', subject: 5, body: 'b' }).ok).toBe(false)
  })
})
