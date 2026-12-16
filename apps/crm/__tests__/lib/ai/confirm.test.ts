import { vi } from '@/i18n/vi'
import { confirmCard, type ConfirmDeps } from '@/lib/ai/confirm'
import type { Prospect } from '@/lib/crm/types'

const UID = '22222222-2222-4222-8222-222222222222'
const PID = '11111111-1111-4111-8111-111111111111'
const prospect = {
  id: PID, full_name: 'Chị Lan', phone: '0912345678', email: null, facebook_name: null, facebook_url: null, birth_year: null,
  city: null, state_region: null, residence: null, has_spouse: false, children_ages: [], source: null, source_detail: null,
  owner_id: UID, notes: null,
} as unknown as Prospect

const card = (type: string, fields: Record<string, string>, extra: Record<string, unknown> = {}) => ({
  type, prospectId: PID, ...extra, fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
})

function setup(over: Partial<ConfirmDeps> = {}) {
  const lines: string[] = []
  const mocks = {
    createProspect: jest.fn(async (form: FormData) => (void form, ({ ok: true as const, value: { id: 'new-id' } }))),
    saveProspect: jest.fn(async (id: string, form: FormData) => (void [id, form], ({ ok: true as const, value: null }))),
    logInteraction: jest.fn(async (id: string, form: FormData) => (void [id, form], ({ ok: true as const, value: { id: 'i1' } }))),
  }
  const deps = {
    session: async () => ({ id: UID, isAdmin: false, tz: 'America/Chicago' }),
    getProspect: jest.fn(async (id: string) => (id === PID ? prospect : null)),
    duplicates: jest.fn(async () => []),
    ...mocks,
    log: (l: string) => lines.push(l),
    now: () => new Date('2026-12-16T18:00:00Z'),
    ...over,
  } satisfies ConfirmDeps
  return { deps: deps as unknown as ConfirmDeps & typeof mocks, lines }
}

describe('confirmCard', () => {
  it('needs a session', async () => {
    const { deps } = setup({ session: async () => null })
    expect(await confirmCard(deps, card('create_prospect', { full_name: 'A' }))).toEqual({ ok: false, error: vi.ai.notSignedIn })
  })
  it('rejects garbage and unknown types', async () => {
    const { deps } = setup()
    for (const raw of [null, 'x', {}, { type: 'delete_prospect', fields: [] }, { type: 'create_prospect' }]) {
      expect(await confirmCard(deps, raw)).toEqual({ ok: false, error: vi.ai.invalidCard })
    }
  })
  it('create: owner is the session user whatever the card sends', async () => {
    const { deps } = setup()
    const r = await confirmCard(deps, card('create_prospect', { full_name: 'Chị Hoa', owner_id: 'someone-else' }))
    if (!r.ok) throw new Error(JSON.stringify(r))
    expect(r).toEqual({ ok: true, value: { prospectId: 'new-id', href: '/prospects/new-id', summary: 'Đã tạo khách Chị Hoa (id new-id).' } })
    const form = deps.createProspect.mock.calls[0][0] as FormData
    expect(form.get('owner_id')).toBe(UID)
  })
  it('create: duplicates need confirmation', async () => {
    const { deps } = setup({ duplicates: jest.fn(async () => [{ id: PID, full_name: 'Chị Lan' }]) })
    const fields = { full_name: 'Chị Lan', phone: '0912345678' }
    expect(await confirmCard(deps, card('create_prospect', fields))).toEqual({ ok: false, error: vi.ai.dupesNeedConfirm })
    expect(deps.createProspect).not.toHaveBeenCalled()
    const r = await confirmCard(deps, card('create_prospect', fields, { confirmDuplicates: true }))
    expect(r.ok).toBe(true)
    expect(deps.createProspect).toHaveBeenCalledTimes(1)
  })
  it('update: missing prospect is notFound', async () => {
    const { deps } = setup()
    const r = await confirmCard(deps, card('update_prospect', { phone: '0987654321' }, { prospectId: '33333333-3333-4333-8333-333333333333' }))
    expect(r).toEqual({ ok: false, error: vi.errors.notFound })
    expect(deps.saveProspect).not.toHaveBeenCalled()
  })
  it('update: merges current values and reports labels', async () => {
    const { deps } = setup()
    const r = await confirmCard(deps, card('update_prospect', { phone: '0987654321' }))
    expect(r).toEqual({ ok: true, value: { prospectId: PID, href: `/prospects/${PID}`, summary: `Đã sửa ${vi.form.phone} cho Chị Lan.` } })
    const [id, form] = deps.saveProspect.mock.calls[0]
    expect(id).toBe(PID)
    expect(form.get('full_name')).toBe('Chị Lan')
    expect(form.get('phone')).toBe('0987654321')
  })
  it('update: an old stored value that fails today is a readable top-level error', async () => {
    const old = { ...prospect, facebook_url: 'not a link' } as Prospect
    const { deps } = setup({ getProspect: async () => old })
    const r = await confirmCard(deps, card('update_prospect', { phone: '0987654321' }))
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error).toContain(vi.form.facebookUrl)
      expect(r.error).toContain('sửa trên trang khách')
      expect(r.fieldErrors).toBeUndefined()
    }
    expect(deps.saveProspect).not.toHaveBeenCalled()
  })
  it('update: errors on card keys stay as fieldErrors', async () => {
    const { deps } = setup()
    const r = await confirmCard(deps, card('update_prospect', { phone: 'abc' }))
    expect(r.ok === false && r.fieldErrors?.phone).toBeTruthy()
  })
  it('log: stage signed is refused', async () => {
    const { deps } = setup()
    const r = await confirmCard(deps, card('log_interaction', { outcome: 'reached', channel: 'call', stage: 'signed' }))
    expect(r.ok).toBe(false)
    expect(r.ok === false && (r.error === vi.errors.useConvert || r.fieldErrors?.stage === vi.errors.useConvert)).toBe(true)
    expect(deps.logInteraction).not.toHaveBeenCalled()
  })
  it('log: converts Chicago time to ISO', async () => {
    const { deps } = setup()
    const r = await confirmCard(deps, card('log_interaction', { outcome: 'reached', channel: 'call', occurred_at: '2026-12-16T09:30' }))
    expect(r.ok && r.value.summary).toBe(`Đã ghi lần nói chuyện cho Chị Lan (id khách ${PID}).`)
    const form = deps.logInteraction.mock.calls[0][1] as FormData
    expect(form.get('occurred_at')).toBe('2026-12-16T15:30:00.000Z')
  })
  it('passes an action failure through', async () => {
    const { deps } = setup({ saveProspect: jest.fn(async () => ({ ok: false as const, error: 'boom' })) })
    expect(await confirmCard(deps, card('update_prospect', { phone: '0987654321' }))).toEqual({ ok: false, error: 'boom' })
  })
  it('logs no field values', async () => {
    const { deps, lines } = setup()
    await confirmCard(deps, card('create_prospect', { full_name: 'Chị Secret', phone: '0911122233' }))
    expect(lines).toEqual([`ai.confirm user=${UID} type=create_prospect ok=true`])
  })
})
