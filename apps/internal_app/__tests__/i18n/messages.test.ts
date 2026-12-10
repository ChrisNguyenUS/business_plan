import fs from 'node:fs'
import path from 'node:path'
import { MESSAGES, STAGE_TERMS, translateMessage } from '@/i18n/message-catalog'
import { en } from '@/i18n/en'
import { vi } from '@/i18n/vi'
import { dictionaryFor } from '@/i18n/dictionaries'
import { STAGE_LABELS } from '@/lib/eb3/stages'
import { parseField } from '@/lib/inline/fields'
import { parseTaskTitle, parseDueOn } from '@/lib/tasks/validation'
import { parseNoteBody } from '@/lib/notes/validation'
import { parseFee } from '@/lib/jobs/validation'
import { parseFieldGroup, parsePayment } from '@/lib/eb3/validation'
import { INVITE_MESSAGES, NOT_SET_UP } from '@/lib/portal/invite'
import { clientDeleteBlocker } from '@/lib/clients/delete-guard'

const slots = (text: string) => [...text.matchAll(/\{(\d+)/g)].map((m) => m[1])

describe('message catalog', () => {
  it('Vietnamese uses only placeholders the English message has, and is never empty', () => {
    for (const [source, target] of MESSAGES) {
      expect(target.trim()).not.toBe('')
      for (const n of slots(target)) expect(slots(source)).toContain(n)
    }
  })

  it('has one entry per English message', () => {
    const seen = MESSAGES.map(([source]) => source)
    expect(seen.filter((s, i) => seen.indexOf(s) !== i)).toEqual([])
  })

  it('stage names match the Vietnamese stage names in the dictionary', () => {
    const table = new Map(STAGE_TERMS)
    for (const [stage, label] of Object.entries(STAGE_LABELS)) {
      expect(table.get(label)).toBe(vi.statuses.eb3Stage[stage])
    }
  })

  it('English stays as it is, Vietnamese translates', () => {
    expect(en.err('Not signed in.')).toBe('Not signed in.')
    expect(vi.err('Not signed in.')).toBe('Bạn chưa đăng nhập.')
    expect(dictionaryFor('vi').err("This record isn't available.")).toBe('Không mở được mục này.')
  })

  it('leaves unknown text (for example a database message) untouched', () => {
    expect(vi.err('duplicate key value violates unique constraint')).toBe('duplicate key value violates unique constraint')
  })

  it('fills parameters and translates the field label inside them', () => {
    const phone = parseField('phone', 'x'.repeat(31))
    expect(phone.ok ? '' : vi.err(phone.error)).toBe('Số điện thoại quá dài (tối đa 30 ký tự).')
    expect(vi.err('Wage must be a dollar amount like 1500 or 1,500.50 (at most $99,999,999.99).')).toBe(
      'Mức lương phải là số tiền đô la như 1500 hoặc 1,500.50 (tối đa $99,999,999.99).'
    )
    expect(vi.err('PERM filed must be a real date.')).toBe('Ngày nộp PERM phải là ngày có thật.')
    expect(vi.err('Select at most 200 rows at a time.')).toBe('Mỗi lần chọn tối đa 200 dòng.')
    expect(vi.err('The client note is too long (at most 2000 characters).')).toBe('Ghi chú cho khách quá dài (tối đa 2000 ký tự).')
    expect(vi.err("Interview scheduled is not a stage on this case's path.")).toBe('Đã hẹn phỏng vấn không thuộc diện xử lý của hồ sơ này.')
    expect(vi.err('Phone: Phone needs at least 7 digits. Already saved: Email.')).toBe('Số điện thoại: Số điện thoại cần ít nhất 7 chữ số. Đã lưu: Email.')
  })

  it('translates the delete guard with counts', () => {
    const message = clientDeleteBlocker({ cases: 2, jobs: 1, eb3Cases: 1 })!
    expect(vi.err(message)).toBe('Khách hàng này vẫn còn 2 hồ sơ, 1 dịch vụ và 1 hồ sơ EB-3. Hãy xóa chúng trước.')
    expect(vi.err(clientDeleteBlocker({ cases: 1, jobs: 0 })!)).toBe('Khách hàng này vẫn còn 1 hồ sơ. Hãy xóa chúng trước.')
  })

  it('covers the portal invite messages', () => {
    for (const message of [...Object.values(INVITE_MESSAGES), NOT_SET_UP]) expect(vi.err(message)).not.toBe(message)
  })

  it('covers what the shared parsers return', () => {
    const errors: string[] = []
    const take = (r: { ok: boolean; error?: string }) => {
      if (!r.ok && r.error) errors.push(r.error)
    }
    take(parseField('email', 'nope'))
    take(parseField('a_number', 'x'))
    take(parseField('priority_date', '2020-13-40'))
    take(parseField('receipt_number', 'abc'))
    take(parseTaskTitle(''))
    take(parseDueOn('soon'))
    take(parseNoteBody(''))
    take(parseFee('1.500'))
    take(parseFieldGroup('dates', new Map([['priority_date', 'x']]) as never))
    take(parsePayment(new Map([['amount', '0']]) as never))
    expect(errors.length).toBeGreaterThanOrEqual(9)
    for (const message of errors) expect(vi.err(message)).not.toBe(message)
  })
})

// Every fixed English message written in an action or a parser has a translation
// (or is listed here on purpose: model-facing or developer-facing text).
const LEFT_ENGLISH = new Set<string>([
  'Cannot check status without receipt number',
  'Not authenticated',
  'empty',
  // Artifact of the sample word used for ${label}: the real messages are 'Enter a first name.' and 'Enter a last name.'.
  'Enter a Phone.',
  // Which step of the portal invite failed; the action shows INVITE_MESSAGES.failed instead.
  'find user', 'find user by id', 'latest invite', 'close invites', 'create user', 'recovery link', 'link client', 'unlink client', 'allow auto-link', 'record invite',
])

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return sources(full)
    return /\.tsx?$/.test(entry.name) ? [full] : []
  })
}

describe('message coverage', () => {
  it('every fixed message returned as `error` has a Vietnamese text', () => {
    const root = path.join(__dirname, '../../src')
    const found: string[] = []
    const literal = /(?:error:\s*|fail\(\s*)(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g
    for (const file of [...sources(path.join(root, 'actions')), ...sources(path.join(root, 'lib'))]) {
      const text = fs.readFileSync(file, 'utf8')
      for (const m of text.matchAll(literal)) found.push((m[1] ?? m[2]).replace(/\\'/g, "'"))
    }
    // Named constants that hold a message.
    for (const file of sources(path.join(root, 'lib'))) {
      const text = fs.readFileSync(file, 'utf8')
      for (const m of text.matchAll(/^\s*(?:export )?const [A-Z_]+ = (?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/gm)) {
        const value = (m[1] ?? m[2]).replace(/\\'/g, "'")
        if (/^[A-Z][a-z].*[.!]$/.test(value) || /\s/.test(value) && /^(Unknown|Only|Could|Task|Note|View|Name|A view|That|This|Search|Portal|Nothing|Client|No email|The assistant)/.test(value)) found.push(value)
      }
    }
    // Messages built with ${...}: fill the holes with a sample word and check the shape is known.
    const built = /(?:error:\s*|fail\(\s*)`((?:[^`\\]|\\.)*)`/g
    for (const file of [...sources(path.join(root, 'actions')), ...sources(path.join(root, 'lib'))]) {
      const text = fs.readFileSync(file, 'utf8')
      for (const m of text.matchAll(built)) {
        if (/^\$\{[^}]*\}$/.test(m[1])) continue
        found.push(m[1].replace(/\$\{[^}]*\}/g, 'Phone'))
      }
    }
    const missing = [...new Set(found)].filter(
      (message) => /\s/.test(message) && /^[\x20-\x7e]+$/.test(message) && !LEFT_ENGLISH.has(message) && translateMessage(message) === message
    )
    expect(missing).toEqual([])
  })
})
