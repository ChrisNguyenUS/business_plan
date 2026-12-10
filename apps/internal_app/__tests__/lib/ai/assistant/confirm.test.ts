import { confirmCard, type ConfirmDeps } from '@/lib/ai/assistant/confirm'
import type { ClientPeekData } from '@/lib/peek/types'

const ID = '11111111-1111-4111-8111-111111111111'
const NEW = '33333333-3333-4333-8333-333333333333'
const client = { kind: 'client', id: ID, name: 'Tran, Lan' } as ClientPeekData

const ok = async () => ({ ok: true as const, value: null })

function deps(over: Partial<ConfirmDeps> = {}) {
  const d = {
    session: async () => ({ id: 'u1', isAdmin: false }),
    load: jest.fn(async () => client as never),
    log: jest.fn(),
    actions: {
      createClient: jest.fn<Promise<{ id: string; alreadyConverted: boolean }>, [FormData]>(async () => ({ id: NEW, alreadyConverted: false })),
      createCase: jest.fn<Promise<string>, [FormData]>(async () => NEW),
      createEb3Case: jest.fn<Promise<unknown>, [FormData]>(async () => ({ ok: true as const, value: { id: NEW } })),
      saveClientField: jest.fn<Promise<unknown>, unknown[]>(async () => ok()),
      saveEb3Field: jest.fn<Promise<unknown>, unknown[]>(async () => ok()),
      addTask: jest.fn<Promise<unknown>, [unknown]>(async () => ({ ok: true as const, value: { id: NEW } })),
      addNote: jest.fn<Promise<unknown>, unknown[]>(async () => ok()),
    },
    ...over,
  }
  return d as unknown as Omit<ConfirmDeps, 'actions' | 'load' | 'log'> & { load: jest.Mock; log: jest.Mock; actions: Record<keyof ConfirmDeps['actions'], jest.Mock> }
}
const card = (type: string, fields: Record<string, string>, recordRef?: unknown) => ({
  type,
  recordRef,
  fields: Object.entries(fields).map(([key, value]) => ({ key, value })),
})
const noActionsCalled = (d: ReturnType<typeof deps>) => {
  for (const fn of Object.values(d.actions)) expect(fn).not.toHaveBeenCalled()
}

describe('confirmCard guards', () => {
  it('needs a staff session', async () => {
    const d = deps({ session: async () => null })
    expect(await confirmCard(d, card('add_task', { title: 'x' }))).toEqual({ ok: false, error: 'Not signed in.' })
    noActionsCalled(d)
  })

  it('rejects malformed input, unknown or forged card types', async () => {
    const d = deps()
    for (const bad of [null, 'x', 42, {}, { type: 'delete_client', fields: [] }, { type: 'change_status', fields: [{ key: 'status', value: 'approved' }] }, { type: 'add_task', fields: 'nope' }]) {
      expect((await confirmCard(d, bad)).ok).toBe(false)
    }
    noActionsCalled(d)
  })

  it('re-validates values: bad phone, missing required field', async () => {
    const d = deps()
    expect((await confirmCard(d, card('create_client', { first_name: 'Lan', last_name: 'N', date_of_birth: '1990-04-03', phone: 'abc' }))).ok).toBe(false)
    expect((await confirmCard(d, card('create_client', { first_name: 'Lan', last_name: 'N' }))).ok).toBe(false)
    expect((await confirmCard(d, card('add_task', { title: '   ' }))).ok).toBe(false)
    noActionsCalled(d)
  })

  it('forged record ids: not a uuid, not visible, or a different kind than the card says', async () => {
    const d = deps()
    expect((await confirmCard(d, card('create_case', { form_type: 'n400' }, { kind: 'client', id: 'nope' }))).ok).toBe(false)
    expect((await confirmCard(d, card('create_case', { form_type: 'n400' }, { kind: 'case', id: ID }))).ok).toBe(false)
    expect((await confirmCard(d, card('create_case', { form_type: 'n400' }))).ok).toBe(false)
    const hidden = deps({ load: jest.fn(async () => null) })
    expect(await confirmCard(hidden, card('create_case', { form_type: 'n400' }, { kind: 'client', id: ID }))).toEqual({ ok: false, error: "This record isn't available." })
    const wrongKind = deps({ load: jest.fn(async () => ({ kind: 'case', id: ID, name: 'x' }) as never) })
    expect((await confirmCard(wrongKind, card('add_note', { body: 'x' }, { kind: 'client', id: ID }))).ok).toBe(false)
    noActionsCalled(d)
    noActionsCalled(hidden)
    noActionsCalled(wrongKind)
  })
})

describe('confirmCard writes through the existing actions', () => {
  it('create_client builds the form data, never includes SSN or passport, and returns the new client', async () => {
    const d = deps()
    const r = await confirmCard(
      d,
      card('create_client', {
        first_name: ' Lan ',
        last_name: 'Nguyen',
        date_of_birth: '1990-04-03',
        phone: '713 555 0100',
        email: 'LAN@x.co',
        address_street: '1 Main St',
        ssn: '123-45-6789',
        passport_number: 'C1234567',
        status: 'approved',
      })
    )
    expect(r).toEqual({
      ok: true,
      value: { kind: 'client', id: NEW, href: `/clients/${NEW}`, summary: expect.stringContaining('Lan Nguyen') },
    })
    const fd = d.actions.createClient.mock.calls[0][0] as FormData
    expect(fd.get('first_name')).toBe('Lan')
    expect(fd.get('last_name')).toBe('Nguyen')
    expect(fd.get('date_of_birth')).toBe('1990-04-03')
    expect(fd.get('email')).toBe('lan@x.co')
    expect(fd.get('address_street')).toBe('1 Main St')
    expect(fd.has('ssn')).toBe(false)
    expect(fd.has('passport_number')).toBe(false)
    expect(fd.has('source_lead_id')).toBe(false)
    expect(fd.has('status')).toBe(false)
    expect(d.load).not.toHaveBeenCalled()
  })

  it('create_client keeps an address abroad flagged as abroad', async () => {
    const d = deps()
    await confirmCard(d, card('create_client', { first_name: 'L', last_name: 'N', date_of_birth: '1990-04-03', address_country: 'Vietnam' }))
    const fd = d.actions.createClient.mock.calls[0][0] as FormData
    expect(fd.get('address_country')).toBe('Vietnam')
    expect(fd.get('address_abroad')).toBe('on')
  })

  it('a thrown error from the action becomes a plain message', async () => {
    const d = deps()
    d.actions.createClient.mockRejectedValue(new Error('duplicate key value violates ...'))
    const r = await confirmCard(d, card('create_client', { first_name: 'L', last_name: 'N', date_of_birth: '1990-04-03' }))
    expect(r).toEqual({ ok: false, error: 'Could not create the client. Try again.' })
  })

  it('create_case: simple case with the chosen form, for a client re-checked with the session', async () => {
    const d = deps()
    const r = await confirmCard(d, card('create_case', { form_type: 'n400' }, { kind: 'client', id: ID }))
    expect(d.load).toHaveBeenCalledWith({ kind: 'client', id: ID }, false)
    const fd = d.actions.createCase.mock.calls[0][0] as FormData
    expect(fd.get('case_type')).toBe('simple')
    expect(fd.get('primary_client_id')).toBe(ID)
    expect(fd.getAll('form_types')).toEqual(['n400'])
    expect(r).toMatchObject({ ok: true, value: { kind: 'case', id: NEW, href: `/cases/${NEW}` } })
  })

  it('create_eb3_case: creates, then saves the employer', async () => {
    const d = deps()
    const r = await confirmCard(d, card('create_eb3_case', { path: 'vn_consular', category: 'EB3_OW', employer_name: 'Acme' }, { kind: 'client', id: ID }))
    const fd = d.actions.createEb3Case.mock.calls[0][0] as FormData
    expect(fd.get('client_id')).toBe(ID)
    expect(fd.get('path')).toBe('vn_consular')
    expect(fd.get('visa_category')).toBe('EB3_OW')
    expect(d.actions.saveEb3Field).toHaveBeenCalledWith(NEW, 'employer_name', 'Acme')
    expect(r).toMatchObject({ ok: true, value: { kind: 'eb3', id: NEW, href: `/eb3/${NEW}` } })
  })

  it('create_eb3_case: a failed employer save does not hide the created case', async () => {
    const d = deps()
    d.actions.saveEb3Field.mockResolvedValue({ ok: false, error: 'no' })
    const r = await confirmCard(d, card('create_eb3_case', { path: 'us_aos', category: 'EB3', employer_name: 'Acme' }, { kind: 'client', id: ID }))
    expect(r).toMatchObject({ ok: true, value: { id: NEW, summary: expect.stringContaining('employer') } })
  })

  it('create_eb3_case: surfaces the action error and saves no employer', async () => {
    const d = deps()
    d.actions.createEb3Case.mockResolvedValue({ ok: false, error: 'Choose a path.' })
    const r = await confirmCard(d, card('create_eb3_case', { path: 'us_aos', category: 'EB3', employer_name: 'Acme' }, { kind: 'client', id: ID }))
    expect(r).toEqual({ ok: false, error: 'Choose a path.' })
    expect(d.actions.saveEb3Field).not.toHaveBeenCalled()
  })

  it('update_client saves each filled field through saveClientField and skips blanks', async () => {
    const d = deps()
    const r = await confirmCard(d, card('update_client', { phone: '713-555-9999', email: '', a_number: 'a123456789' }, { kind: 'client', id: ID }))
    expect(d.actions.saveClientField.mock.calls).toEqual([
      [ID, 'phone', '713-555-9999'],
      [ID, 'a_number', 'A123456789'],
    ])
    expect(r).toMatchObject({ ok: true, value: { kind: 'client', id: ID, href: `/clients/${ID}` } })
  })

  it('update_client stops at the first failure and names what was saved', async () => {
    const d = deps()
    d.actions.saveClientField.mockResolvedValueOnce({ ok: true, value: null }).mockResolvedValueOnce({ ok: false, error: 'Client not found or not editable.' })
    const r = await confirmCard(d, card('update_client', { phone: '713-555-9999', email: 'a@b.co' }, { kind: 'client', id: ID }))
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('Client not found or not editable.') })
    expect((r as { error: string }).error).toMatch(/Phone/)
  })

  it('update_client only allows phone, email and A-Number (a forged name field is ignored, and alone it is refused)', async () => {
    const d = deps()
    expect((await confirmCard(d, card('update_client', { first_name: 'Evil' }, { kind: 'client', id: ID }))).ok).toBe(false)
    noActionsCalled(d)
  })

  it('add_task with and without a link', async () => {
    const d = deps()
    const linked = await confirmCard(d, card('add_task', { title: 'Gọi anh Minh', due_on: '2026-12-11' }, { kind: 'client', id: ID }))
    expect(d.actions.addTask).toHaveBeenCalledWith({ title: 'Gọi anh Minh', due_on: '2026-12-11', link: { kind: 'client', id: ID } })
    expect(linked).toMatchObject({ ok: true, value: { kind: 'task', id: NEW, href: `/clients/${ID}` } })
    const free = await confirmCard(d, card('add_task', { title: 'Mua giấy' }))
    expect(d.actions.addTask).toHaveBeenLastCalledWith({ title: 'Mua giấy', due_on: null, link: null })
    expect(free).toMatchObject({ ok: true, value: { kind: 'task', href: null } })
  })

  it('add_note on a case', async () => {
    const d = deps({ load: jest.fn(async () => ({ kind: 'case', id: ID, name: 'Tran, Lan' }) as never) })
    const r = await confirmCard(d, card('add_note', { body: ' Khách hẹn gọi lại ' }, { kind: 'case', id: ID }))
    expect(d.actions.addNote).toHaveBeenCalledWith({ kind: 'case', id: ID }, 'Khách hẹn gọi lại')
    expect(r).toMatchObject({ ok: true, value: { kind: 'note', href: `/cases/${ID}` } })
  })

  it('returns the action error text for task and note failures', async () => {
    const d = deps()
    d.actions.addTask.mockResolvedValue({ ok: false, error: 'Unknown record.' })
    expect(await confirmCard(d, card('add_task', { title: 'x' }))).toEqual({ ok: false, error: 'Unknown record.' })
  })

  it('logs type and outcome only, never values', async () => {
    const d = deps()
    await confirmCard(d, card('add_note', { body: 'SECRETBODY' }, { kind: 'client', id: ID }))
    const lines = d.log.mock.calls.map((c) => c[0]).join('\n')
    expect(lines).toContain('ai.confirm user=u1 type=add_note ok=true')
    expect(lines).not.toContain('SECRET')
  })
})
