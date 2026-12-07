import { escapeHtml } from '@/lib/html'
import type { Result } from '@/lib/jobs/types'

// Pure: the reminder draft staff edit, and the email built from what they send. No I/O.

export type ReminderKind = 'eb3' | 'job'
export type ReminderLanguage = 'vi' | 'en'

/** The fields of an EB-3 or job document request this module reads. */
export interface ReminderSourceRequest {
  direction: string
  status: string
  title_en: string
  title_vi: string | null
  due_on: string | null
  review_note: string | null
  created_at: string
  dependent_id?: string | null
}

export interface ReminderItem {
  titleEn: string
  titleVi: string | null
  /** A dependent's full name; null for the principal's (or a service's) documents. */
  person: string | null
  dueOn: string | null
  /** Manna's note, only when the client has to fix the document. */
  fix: string | null
}

const OWED = new Set(['required', 'action_required'])
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** What the client still has to submit: soonest due first, undated last, then oldest first. */
export function outstanding(requests: ReminderSourceRequest[], people: ReadonlyMap<string, string> = new Map()): ReminderItem[] {
  return requests
    .filter((r) => r.direction === 'to_client' && OWED.has(r.status))
    .sort((a, b) => {
      if (a.due_on !== b.due_on) {
        if (a.due_on === null) return 1
        if (b.due_on === null) return -1
        return a.due_on < b.due_on ? -1 : 1
      }
      return a.created_at.localeCompare(b.created_at)
    })
    .map((r) => ({
      titleEn: r.title_en,
      titleVi: r.title_vi,
      person: r.dependent_id ? people.get(r.dependent_id) ?? null : null,
      dueOn: r.due_on,
      fix: r.status === 'action_required' && r.review_note?.trim() ? r.review_note.trim() : null,
    }))
}

/** "2026-12-05" → "05/12/2026" (vi) or "Dec 5, 2026" (en). No time zone involved. */
export function formatDue(iso: string, language: ReminderLanguage): string {
  const [y, m, d] = iso.split('-')
  return language === 'vi' ? `${d}/${m}/${y}` : `${MONTHS[Number(m) - 1]} ${Number(d)}, ${y}`
}

const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()

export interface DraftInput {
  kind: ReminderKind
  language: ReminderLanguage
  clientName: string
  /** The job's description; null for EB-3 (or a job without one). */
  serviceEn: string | null
  /** The job template's Vietnamese title, when there is one. */
  serviceVi: string | null
  items: ReminderItem[]
}

/** The pre-filled subject and plain-text body staff start from. */
export function renderReminderDraft(input: DraftInput): { subject: string; body: string } {
  const vi = input.language === 'vi'
  const name = input.clientName.trim()
  const serviceEn = input.serviceEn?.trim() ? oneLine(input.serviceEn) : null
  const serviceVi = input.serviceVi?.trim() ? oneLine(input.serviceVi) : serviceEn
  const eb3 = input.kind === 'eb3'

  const subjectName = eb3 ? (vi ? 'hồ sơ EB-3' : 'your EB-3 case') : vi ? serviceVi ?? 'dịch vụ của bạn' : serviceEn ?? 'your service'
  const subject = oneLine(vi ? `[Manna] Giấy tờ cần nộp — ${subjectName}` : `[Manna] Documents we need — ${subjectName}`).slice(0, 200).trim()

  const target = eb3
    ? vi ? 'hồ sơ EB-3 của bạn' : 'your EB-3 case'
    : vi ? (serviceVi ? `dịch vụ "${serviceVi}"` : 'dịch vụ của bạn') : serviceEn ? `your "${serviceEn}" service` : 'your service'

  const list = input.items
    .map((item) => {
      const title = vi ? item.titleVi?.trim() || item.titleEn : item.titleEn
      let line = `- ${title}`
      if (item.person) line += ` (${item.person})`
      if (item.dueOn) line += vi ? ` — hạn ${formatDue(item.dueOn, 'vi')}` : ` — due ${formatDue(item.dueOn, 'en')}`
      if (item.fix) line += `\n  ${vi ? 'Cần sửa' : 'Needs changes'}: ${oneLine(item.fix)}`
      return line
    })
    .join('\n')

  const body = [
    vi ? (name ? `Xin chào ${name},` : 'Xin chào,') : name ? `Hello ${name},` : 'Hello,',
    vi ? `Manna cần bạn nộp các giấy tờ sau cho ${target}:` : `Manna needs the following documents for ${target}:`,
    list,
    vi
      ? 'Bạn có thể tải giấy tờ lên trong portal khách hàng của Manna (nút bên dưới). Nếu có câu hỏi, bạn chỉ cần trả lời email này.'
      : 'You can upload them in your Manna client portal (button below). If you have questions, just reply to this email.',
    'Manna One Solution',
  ].join('\n\n')

  return { subject, body }
}

/** The email that leaves: the staff text as typed, escaped in HTML, plus a portal button. */
export function renderReminderEmail(input: {
  subject: string
  body: string
  language: ReminderLanguage
  portalUrl: string
}): { subject: string; html: string; text: string } {
  const button = input.language === 'vi' ? 'Mở portal' : 'Open the portal'
  const body = input.body.trim()
  const paragraphs = body
    .split(/\r?\n[ \t]*\r?\n/)
    .map((p) => `<p style="margin:0 0 12px">${p.split(/\r?\n/).map(escapeHtml).join('<br>')}</p>`)
    .join('')
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1f2937">${paragraphs}` +
    `<p style="margin:20px 0"><a href="${escapeHtml(input.portalUrl)}" style="display:inline-block;padding:10px 18px;background:#3AAFB9;color:#ffffff;text-decoration:none;border-radius:6px">${button}</a></p></div>`
  return { subject: oneLine(input.subject), html, text: `${body}\n\n${button}: ${input.portalUrl}` }
}

export function reminderPortalUrl(origin: string, kind: ReminderKind, id: string, language: ReminderLanguage): string {
  return kind === 'eb3' ? `${origin}/${language}/portal/documents` : `${origin}/${language}/portal/services/${id}`
}

export interface ReminderInput {
  language: ReminderLanguage
  subject: string
  body: string
}

/** Checks what the browser sent before anything is emailed. */
export function parseReminderInput(input: unknown): Result<ReminderInput> {
  const raw = (input ?? {}) as Record<string, unknown>
  if (raw.language !== 'vi' && raw.language !== 'en') return { ok: false, error: 'Choose Vietnamese or English.' }
  const subject = typeof raw.subject === 'string' ? raw.subject.trim() : ''
  if (subject.length < 1 || subject.length > 200) return { ok: false, error: 'Write a subject (up to 200 characters).' }
  const body = typeof raw.body === 'string' ? raw.body.trim() : ''
  if (body.length < 1 || body.length > 10000) return { ok: false, error: 'Write the email (up to 10,000 characters).' }
  return { ok: true, value: { language: raw.language, subject, body } }
}
