import { applyProposal, type ApplyDeps } from '@/lib/ai/chat-apply'
import type { ClientPeekData, CasePeekData } from '@/lib/peek/types'

const ID = '11111111-1111-4111-8111-111111111111'
const FORM = '22222222-2222-4222-8222-222222222222'

const client: ClientPeekData = {
  kind: 'client', id: ID, name: 'Tran, Lan', phone: null, email: null, aNumber: null, dateOfBirth: null, address: null,
  cases: [], eb3: [], notes: [], legacyNotes: null, tasks: [], today: '2026-12-08', starred: false, isAdmin: false,
}
const kase: CasePeekData = {
  kind: 'case', id: ID, name: 'Tran, Lan', clientId: null, status: 'filed', caseType: 'N-400',
  forms: [{ id: FORM, formType: 'N-400', receipt: null }], notes: [], legacyNotes: null, tasks: [], today: '2026-12-08',
  starred: false, isAdmin: false,
}

const peek = `client:${ID}`

describe('applyProposal', () => {
  function applyDeps(data = client as ClientPeekData | CasePeekData): ApplyDeps {
    const ok = async () => ({ ok: true as const, value: null })
    return {
      session: async () => ({ id: 'u1', isAdmin: false }),
      load: jest.fn(async () => data),
      log: jest.fn(),
      actions: {
        saveClientField: jest.fn(ok),
        saveEb3Field: jest.fn(ok),
        saveReceiptNumber: jest.fn(ok),
        addNote: jest.fn(ok),
        addTask: jest.fn(ok),
      },
    }
  }
  const pay = (o: Record<string, unknown>) => ({ type: 'note', field: null, form_id: null, value: null, title: null, due_on: null, ...o })

  it('needs a staff session and a loadable record', async () => {
    const d = applyDeps()
    expect((await applyProposal({ ...d, session: async () => null }, peek, pay({ value: 'x' }))).ok).toBe(false)
    expect((await applyProposal({ ...d, load: async () => null }, peek, pay({ value: 'x' }))).ok).toBe(false)
    expect((await applyProposal(d, 'bad', pay({ value: 'x' }))).ok).toBe(false)
    expect(d.actions.addNote).not.toHaveBeenCalled()
  })

  it('maps each proposal type to the existing action with the open record', async () => {
    const d = applyDeps()
    expect((await applyProposal(d, peek, pay({ type: 'field', field: 'email', value: 'A@B.co' }))).ok).toBe(true)
    expect(d.actions.saveClientField).toHaveBeenCalledWith(ID, 'email', 'a@b.co')
    await applyProposal(d, peek, pay({ value: ' hello ' }))
    expect(d.actions.addNote).toHaveBeenCalledWith({ kind: 'client', id: ID }, 'hello')
    await applyProposal(d, peek, pay({ type: 'task', title: 'Call', due_on: '2026-12-10' }))
    expect(d.actions.addTask).toHaveBeenCalledWith({ title: 'Call', due_on: '2026-12-10', link: { kind: 'client', id: ID } })

    const c = applyDeps(kase)
    await applyProposal(c, `case:${ID}`, pay({ type: 'receipt', form_id: FORM, value: 'ioe0912345678' }))
    expect(c.actions.saveReceiptNumber).toHaveBeenCalledWith(ID, FORM, 'IOE0912345678')
  })

  it('maps EB-3 fields to saveEb3Field', async () => {
    const eb3 = { ...client, kind: 'eb3', employer: null, priorityDate: null, events: [] } as never
    const d = applyDeps(eb3)
    await applyProposal(d, `eb3:${ID}`, pay({ type: 'field', field: 'employer_name', value: 'Acme' }))
    expect(d.actions.saveEb3Field).toHaveBeenCalledWith(ID, 'employer_name', 'Acme')
  })

  it('never trusts the client payload: forged, foreign or forbidden proposals are refused', async () => {
    const d = applyDeps()
    const bad = [
      pay({ type: 'status', field: 'status', value: 'approved' }),
      pay({ type: 'field', field: 'ssn', value: '123' }),
      pay({ type: 'field', field: 'phone', value: 'not a phone' }),
      pay({ type: 'receipt', form_id: FORM, value: 'IOE0912345678' }), // client has no forms
      pay({ type: 'field', field: 'employer_name', value: 'Acme' }),
      null,
      'x',
    ]
    for (const b of bad) expect((await applyProposal(d, peek, b)).ok).toBe(false)
    const calls = Object.values(d.actions).flatMap((f) => (f as jest.Mock).mock.calls)
    expect(calls).toEqual([])
  })

  it('passes the action error through, and logs no values', async () => {
    const d = applyDeps()
    ;(d.actions.addNote as jest.Mock).mockResolvedValue({ ok: false, error: 'Not allowed.' })
    expect(await applyProposal(d, peek, pay({ value: 'TOPSECRET' }))).toEqual({ ok: false, error: 'Not allowed.' })
    expect((d.log as jest.Mock).mock.calls.join('\n')).not.toContain('TOPSECRET')
  })
})

