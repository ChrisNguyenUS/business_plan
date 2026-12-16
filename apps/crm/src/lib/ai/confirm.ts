// apps/crm/src/lib/ai/confirm.ts
// Create / Confirm on an assistant card. The browser sends a card; nothing in it is trusted.
// Only type, prospectId, confirmDuplicates and fields[].key/value are read. Values are re-parsed
// with the same rules as the forms, the prospect is loaded again with the user's own session,
// and only then the existing action runs (same validation, RLS and revalidation as the forms).
import { vi } from '@/i18n/vi'
import type { Prospect, Result } from '@/lib/crm/types'
import { PROSPECT_SPECS, cardToForm, isCardType, type CardDuplicate, type CardType } from './cards'

export interface Created { prospectId: string; href: string; summary: string }

export interface ConfirmDeps {
  session: () => Promise<{ id: string; isAdmin: boolean; tz: string } | null>
  getProspect: (id: string) => Promise<Prospect | null>
  duplicates: (phone: string | null, facebookUrl: string | null, email: string | null) => Promise<CardDuplicate[]>
  createProspect: (form: FormData) => Promise<Result<{ id: string }>>
  saveProspect: (id: string, form: FormData) => Promise<Result<null>>
  logInteraction: (prospectId: string, form: FormData) => Promise<Result<{ id: string }>>
  log: (line: string) => void
  now: () => Date
}

interface ParsedCard {
  type: CardType
  prospectId: string | null
  confirmDuplicates: boolean
  values: Record<string, string>
}

function parseCard(raw: unknown): ParsedCard | null {
  if (!raw || typeof raw !== 'object') return null
  const c = raw as { type?: unknown; prospectId?: unknown; confirmDuplicates?: unknown; fields?: unknown }
  if (!isCardType(c.type) || !Array.isArray(c.fields)) return null
  const values: Record<string, string> = {}
  for (const f of c.fields) {
    const key = (f as { key?: unknown } | null)?.key
    const value = (f as { value?: unknown } | null)?.value
    // The owner is never the card's business: create sets it from the session, update ignores it.
    if (typeof key === 'string' && key !== 'owner_id' && typeof value === 'string' && !(key in values)) values[key] = value
  }
  return {
    type: c.type,
    prospectId: typeof c.prospectId === 'string' ? c.prospectId : null,
    confirmDuplicates: c.confirmDuplicates === true,
    values,
  }
}

const labelOf = (key: string) => PROSPECT_SPECS.find((s) => s.key === key)?.label ?? key

async function perform(deps: ConfirmDeps, session: { id: string; tz: string }, card: ParsedCard): Promise<Result<Created>> {
  const now = deps.now()
  let current: Prospect | undefined
  if (card.type !== 'create_prospect') {
    if (!card.prospectId) return { ok: false, error: vi.errors.notFound }
    const found = await deps.getProspect(card.prospectId)
    if (!found) return { ok: false, error: vi.errors.notFound }
    current = found
  }

  const built = cardToForm(card.type, card.values, now, session.tz, current)
  if (!built.ok) {
    if (card.type === 'update_prospect' && built.fieldErrors) {
      // An error on a key that is not on the card is about stored data the user cannot fix here.
      const stray = Object.entries(built.fieldErrors).find(([key]) => !(key in card.values))
      if (stray) return { ok: false, error: `${labelOf(stray[0])}: ${stray[1]} — sửa trên trang khách.` }
    }
    return built
  }
  const form = built.form

  if (card.type === 'create_prospect') {
    form.set('owner_id', session.id)
    const dupes = await deps.duplicates(card.values.phone || null, card.values.facebook_url || null, card.values.email || null)
    if (dupes.length > 0 && !card.confirmDuplicates) return { ok: false, error: vi.ai.dupesNeedConfirm }
    const r = await deps.createProspect(form)
    if (!r.ok) return r
    return {
      ok: true,
      value: { prospectId: r.value.id, href: `/prospects/${r.value.id}`, summary: `Đã tạo khách ${card.values.full_name} (id ${r.value.id}).` },
    }
  }

  const prospect = current as Prospect
  const href = `/prospects/${prospect.id}`
  if (card.type === 'update_prospect') {
    const r = await deps.saveProspect(prospect.id, form)
    if (!r.ok) return r
    const labels = Object.keys(card.values).map(labelOf).join(', ')
    return { ok: true, value: { prospectId: prospect.id, href, summary: `Đã sửa ${labels} cho ${prospect.full_name}.` } }
  }

  const r = await deps.logInteraction(prospect.id, form)
  if (!r.ok) return r
  return {
    ok: true,
    value: { prospectId: prospect.id, href, summary: `Đã ghi lần nói chuyện cho ${prospect.full_name} (id khách ${prospect.id}).` },
  }
}

export async function confirmCard(deps: ConfirmDeps, raw: unknown): Promise<Result<Created>> {
  const session = await deps.session()
  if (!session) return { ok: false, error: vi.ai.notSignedIn }
  const card = parseCard(raw)
  if (!card) return { ok: false, error: vi.ai.invalidCard }
  const result = await perform(deps, session, card)
  deps.log(`ai.confirm user=${session.id} type=${card.type} ok=${result.ok}`)
  return result
}
