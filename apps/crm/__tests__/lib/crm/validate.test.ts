// apps/crm/__tests__/lib/crm/validate.test.ts
import { isUuid, parseConvertInput, parseInteractionInput, parseProspectInput, parseStageChange } from '@/lib/crm/validate'

const NOW = new Date('2026-12-15T16:00:00Z')
const OWNER = '11111111-1111-4111-8111-111111111111'

describe('parseProspectInput', () => {
  it('requires a name and trims everything', () => {
    const r = parseProspectInput({ full_name: '  Nguyễn Văn An ', phone: ' 713 555 0100 ', email: '' })
    expect(r).toMatchObject({ ok: true, value: { full_name: 'Nguyễn Văn An', phone: '713 555 0100', email: null, has_spouse: false, children_ages: [] } })
  })
  it('reports the missing name on its field', () => {
    const r = parseProspectInput({ full_name: '   ' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fieldErrors?.full_name).toBe('Bắt buộc')
  })
  it.each([['14, 22', [14, 22]], ['14 22', [14, 22]], ['14,22,', [14, 22]], ['', []]])('reads children ages %p', (text, ages) => {
    const r = parseProspectInput({ full_name: 'A', children_ages: text })
    expect(r).toMatchObject({ ok: true, value: { children_ages: ages } })
  })
  it.each(['mười bốn', '14, 61', '-1', '1.5'])('rejects children ages %p on the field', (text) => {
    const r = parseProspectInput({ full_name: 'A', children_ages: text })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fieldErrors?.children_ages).toBeTruthy()
  })
  it('rejects more than 15 children', () => {
    const r = parseProspectInput({ full_name: 'A', children_ages: Array(16).fill('1').join(',') })
    expect(r.ok).toBe(false)
  })
  it('reads the spouse checkbox, birth year, keys and owner', () => {
    const r = parseProspectInput({ full_name: 'A', has_spouse: 'on', birth_year: '1985', residence: 'vn', source: 'fb_ads', owner_id: OWNER })
    expect(r).toMatchObject({ ok: true, value: { has_spouse: true, birth_year: 1985, residence: 'vn', source: 'fb_ads', owner_id: OWNER } })
  })
  it('rejects unknown keys, bad years, bad owner ids and bad emails', () => {
    const r = parseProspectInput({ full_name: 'A', residence: 'jp', source: 'radio', birth_year: '1850', owner_id: 'x', email: 'no-at' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.fieldErrors ?? {}).sort()).toEqual(['birth_year', 'email', 'owner_id', 'residence', 'source'])
  })
  it.each(['713 555 0100', '+84 912 345 678', '(713) 555-0100', '0912.345.678'])('accepts phone %p', (phone) => {
    expect(parseProspectInput({ full_name: 'A', phone }).ok).toBe(true)
  })
  it.each(['12345', 'abc 713 555 0100', '+1 713 555 0100 123456789', '713+555'])('rejects phone %p on the field', (phone) => {
    const r = parseProspectInput({ full_name: 'A', phone })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fieldErrors?.phone).toBeTruthy()
  })
  it.each(['https://facebook.com/an.nguyen', 'https://www.facebook.com/profile.php?id=1', 'https://m.facebook.com/an', 'https://fb.com/an', 'https://fb.me/an', 'facebook.com/an'])('accepts Facebook link %p', (url) => {
    expect(parseProspectInput({ full_name: 'A', facebook_url: url }).ok).toBe(true)
  })
  it('adds https:// to a Facebook link typed without it', () => {
    expect(parseProspectInput({ full_name: 'A', facebook_url: ' facebook.com/an ' })).toMatchObject({ ok: true, value: { facebook_url: 'https://facebook.com/an' } })
  })
  it.each(['an.nguyen', 'https://evilfacebook.com/an', 'https://tiktok.com/@an', 'javascript:alert(1)', 'https://facebook.com.evil.io/an'])('rejects Facebook link %p on the field', (url) => {
    const r = parseProspectInput({ full_name: 'A', facebook_url: url })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fieldErrors?.facebook_url).toBeTruthy()
  })
  it('enforces the database length limits', () => {
    const r = parseProspectInput({ full_name: 'A'.repeat(201) })
    expect(r.ok).toBe(false)
  })
})

describe('parseInteractionInput', () => {
  it('defaults the time to now, the outcome to reached, and needs a channel', () => {
    const r = parseInteractionInput({ channel: 'call' }, NOW)
    expect(r).toMatchObject({ ok: true, value: { outcome: 'reached', next_follow_up_on: null, occurred_at: NOW.toISOString(), channel: 'call', topics: [], duration_minutes: null } })
    expect(parseInteractionInput({}, NOW).ok).toBe(false)
  })
  it('keeps known topics only once and the free text', () => {
    const r = parseInteractionInput({ channel: 'zalo', topics: ['cost', 'dependents', 'cost'], customer_questions: ' Con 14 tuổi đi kịp không? ', duration_minutes: '15' }, NOW)
    expect(r).toMatchObject({ ok: true, value: { topics: ['cost', 'dependents'], customer_questions: 'Con 14 tuổi đi kịp không?', duration_minutes: 15 } })
  })
  it('accepts a single topic sent as a string', () => {
    expect(parseInteractionInput({ channel: 'call', topics: 'cost' }, NOW)).toMatchObject({ ok: true, value: { topics: ['cost'] } })
  })
  it('rejects unknown topics, future times and silly durations', () => {
    expect(parseInteractionInput({ channel: 'call', topics: ['weather'] }, NOW).ok).toBe(false)
    expect(parseInteractionInput({ channel: 'call', occurred_at: '2026-12-15T17:00:00Z' }, NOW).ok).toBe(false)
    expect(parseInteractionInput({ channel: 'call', duration_minutes: '601' }, NOW).ok).toBe(false)
  })
  it('allows five minutes of clock skew', () => {
    expect(parseInteractionInput({ channel: 'call', occurred_at: '2026-12-15T16:04:00Z' }, NOW).ok).toBe(true)
  })
  it('reads the outcome and rejects unknown ones on the field', () => {
    expect(parseInteractionInput({ channel: 'call', outcome: 'no_answer' }, NOW)).toMatchObject({ ok: true, value: { outcome: 'no_answer' } })
    const r = parseInteractionInput({ channel: 'call', outcome: 'maybe' }, NOW)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fieldErrors?.outcome).toBeTruthy()
  })
  it('needs a follow-up date when the customer asked to be called back', () => {
    const r = parseInteractionInput({ channel: 'call', outcome: 'callback' }, NOW)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fieldErrors?.next_follow_up_on).toBe('Bắt buộc')
    expect(parseInteractionInput({ channel: 'call', outcome: 'callback', next_follow_up_on: '2026-12-17' }, NOW))
      .toMatchObject({ ok: true, value: { outcome: 'callback', next_follow_up_on: '2026-12-17' } })
  })
  it('accepts a follow-up date from today (Chicago) up to a year ahead', () => {
    expect(parseInteractionInput({ channel: 'call', next_follow_up_on: '2026-12-15' }, NOW).ok).toBe(true)
    expect(parseInteractionInput({ channel: 'call', next_follow_up_on: '2027-12-15' }, NOW).ok).toBe(true)
    for (const bad of ['2026-12-14', '2027-12-16', '2026-02-30', '17/12/2026']) {
      const r = parseInteractionInput({ channel: 'call', next_follow_up_on: bad }, NOW)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.fieldErrors?.next_follow_up_on).toBeTruthy()
    }
  })
  it('uses the Chicago date for "today" late in the evening', () => {
    // 23:30 Dec 14 in Chicago = 05:30Z Dec 15: Dec 14 is still today there
    expect(parseInteractionInput({ channel: 'call', next_follow_up_on: '2026-12-14' }, new Date('2026-12-15T05:30:00Z')).ok).toBe(true)
  })
})

describe('parseInteractionInput — 041 follow-up and outcomes', () => {
  it('reads an exact follow-up time and its next step', () => {
    const r = parseInteractionInput({ channel: 'call', outcome: 'reached', follow_up_at: '2026-12-17T15:00:00.000Z', next_action: ' Gửi bảng chi phí ', summary: ' Quan tâm ' }, NOW)
    expect(r).toMatchObject({ ok: true, value: { follow_up: { due_at: '2026-12-17T15:00:00.000Z', next_action: 'Gửi bảng chi phí' }, summary: 'Quan tâm' } })
  })
  it('rejects a follow-up time in the past or more than a year out', () => {
    for (const t of ['2026-12-15T10:00:00Z', '2028-01-01T00:00:00Z', 'mai']) {
      const r = parseInteractionInput({ channel: 'call', follow_up_at: t }, NOW)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.fieldErrors?.follow_up_at).toBeTruthy()
    }
  })
  it('a callback needs the customer time (new form field or legacy date)', () => {
    const r = parseInteractionInput({ channel: 'call', outcome: 'callback' }, NOW)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fieldErrors?.follow_up_at).toBe('Khách hẹn gọi lại: chọn giờ khách hẹn')
    expect(parseInteractionInput({ channel: 'call', outcome: 'callback', follow_up_at: '2026-12-16T01:00:00Z' }, NOW).ok).toBe(true)
  })
  it.each(['refused', 'invalid_number'])('accepts outcome %s', (outcome) => {
    expect(parseInteractionInput({ channel: 'call', outcome }, NOW)).toMatchObject({ ok: true, value: { outcome } })
  })
  it.each(['no_answer', 'invalid_number'])('drops conversation text for %s', (outcome) => {
    const r = parseInteractionInput({ channel: 'call', outcome, topics: ['cost'], customer_questions: 'Q', summary: 'S', notes_to_remember: 'N' }, NOW)
    expect(r).toMatchObject({ ok: true, value: { topics: [], customer_questions: null, summary: null, notes_to_remember: 'N' } })
  })
})

describe('parseStageChange', () => {
  it('is null when the stage is left alone', () => {
    expect(parseStageChange({ stage: '' })).toEqual({ ok: true, value: null })
    expect(parseStageChange({})).toEqual({ ok: true, value: null })
  })
  it('refuses signed: that goes through Convert', () => {
    const r = parseStageChange({ stage: 'signed' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toBe('Muốn chuyển sang Đã ký, dùng nút Chuyển thành client.')
  })
  it('needs a reason for lost', () => {
    expect(parseStageChange({ stage: 'lost' }).ok).toBe(false)
    expect(parseStageChange({ stage: 'lost', lost_reason: 'price', lost_note: ' đắt ' })).toEqual({ ok: true, value: { stage: 'lost', lost_reason: 'price', lost_note: 'đắt' } })
  })
  it('keeps an optional appointment time', () => {
    expect(parseStageChange({ stage: 'appointment', appointment_at: '2026-12-18T15:00:00.000Z' })).toEqual({ ok: true, value: { stage: 'appointment', appointment_at: '2026-12-18T15:00:00.000Z' } })
    expect(parseStageChange({ stage: 'appointment' })).toEqual({ ok: true, value: { stage: 'appointment', appointment_at: null } })
  })
})

describe('parseConvertInput', () => {
  it('needs both names, a past date of birth and a path', () => {
    expect(parseConvertInput({ first_name: ' An ', last_name: 'Nguyen', dob: '1985-03-02', path: 'vn_consular' }, NOW))
      .toEqual({ ok: true, value: { first_name: 'An', last_name: 'Nguyen', dob: '1985-03-02', path: 'vn_consular', dependents: [] } })
    expect(parseConvertInput({ first_name: 'An', last_name: 'Nguyen', dob: '2026-12-15', path: 'vn_consular' }, NOW).ok).toBe(false)
    // Date of birth is optional: blank or missing converts with dob null.
    expect(parseConvertInput({ first_name: 'An', last_name: 'Nguyen', dob: '', path: 'vn_consular' }, NOW))
      .toEqual({ ok: true, value: { first_name: 'An', last_name: 'Nguyen', dob: null, path: 'vn_consular', dependents: [] } })
    expect(parseConvertInput({ first_name: 'An', last_name: 'Nguyen', path: 'us_aos' }, NOW).ok).toBe(true)
    expect(parseConvertInput({ first_name: 'An', last_name: '', dob: '1985-03-02', path: 'us_aos' }, NOW).ok).toBe(false)
    expect(parseConvertInput({ first_name: 'An', last_name: 'N', dob: '1985-02-30', path: 'us_aos' }, NOW).ok).toBe(false)
    expect(parseConvertInput({ first_name: 'An', last_name: 'N', dob: '1985-03-02', path: 'mars' }, NOW).ok).toBe(false)
  })
})

describe('parseInteractionInput — editing', () => {
  it('a callback being edited needs no new follow-up time', () => {
    expect(parseInteractionInput({ channel: 'call', outcome: 'callback' }, NOW, { requireCallbackTime: false }).ok).toBe(true)
  })
})

describe('parseConvertInput — dependents (043)', () => {
  const base = { first_name: 'An', last_name: 'Nguyen', dob: '1985-03-02', path: 'us_aos' }
  const dep = (rows: unknown) => parseConvertInput({ ...base, dependents: JSON.stringify(rows) }, NOW)

  it('reads trimmed rows, empty middle name and date as null', () => {
    const r = dep([{ first_name: ' Bình ', middle_name: '', last_name: 'Tran', relation: 'spouse', dob: '' }, { first_name: 'Chi', last_name: 'Nguyen', relation: 'child', dob: '2012-05-01' }])
    expect(r).toMatchObject({ ok: true, value: { dependents: [
      { first_name: 'Bình', middle_name: null, last_name: 'Tran', relation: 'spouse', dob: null },
      { first_name: 'Chi', middle_name: null, last_name: 'Nguyen', relation: 'child', dob: '2012-05-01' },
    ] } })
  })
  it('puts errors on the row field', () => {
    const r = dep([{ first_name: '', last_name: 'N', relation: 'child', dob: '2030-01-01' }])
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.fieldErrors).toMatchObject({ dep_0_first_name: 'Bắt buộc', dep_0_dob: expect.any(String) })
  })
  it('allows one spouse and at most 15 people', () => {
    const s = { first_name: 'A', last_name: 'B', relation: 'spouse' }
    expect(dep([s, s]).ok).toBe(false)
    expect(dep(Array(16).fill({ ...s, relation: 'child' })).ok).toBe(false)
    expect(parseConvertInput({ ...base, dependents: 'not json' }, NOW).ok).toBe(false)
  })
  it('no field means no dependents', () => {
    expect(parseConvertInput(base, NOW)).toMatchObject({ ok: true, value: { dependents: [] } })
  })
})

describe('isUuid', () => {
  it('accepts a database id and nothing else', () => {
    expect(isUuid('11111111-1111-4111-8111-111111111111')).toBe(true)
    expect(isUuid('11111111-1111-4111-8111-11111111111')).toBe(false)
    expect(isUuid("1' or 1=1")).toBe(false)
    expect(isUuid(null)).toBe(false)
    expect(isUuid(42)).toBe(false)
  })
})
