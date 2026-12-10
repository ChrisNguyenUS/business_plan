import {
  TOOL_DEFINITIONS,
  evaluateCard,
  isReadTool,
  isWriteTool,
  toCard,
  type AssistantCard,
} from '@/lib/ai/assistant/tools'

const ID = '11111111-1111-4111-8111-111111111111'
const call = (name: string, args: unknown) => ({ id: 'c1', name, arguments: args })
const make = (name: string, args: unknown) => toCard(call(name, args), () => 'card-1')
const field = (card: AssistantCard, key: string) => card.fields.find((f) => f.key === key)

describe('tool definitions', () => {
  it('asks for dates exactly as written, never converted', () => {
    const create = TOOL_DEFINITIONS.find((t) => t.function.name === 'create_client')!
    const dob = (create.function.parameters as { properties: Record<string, { description: string }> }).properties.date_of_birth.description
    expect(dob).toMatch(/exactly as the user wrote/)
    expect(dob).toContain('2/3/1943')
    expect(dob).toMatch(/Do NOT convert/)
    expect(dob).not.toMatch(/YYYY-MM-DD;/)
    expect(create.function.description).toContain('never converted')
  })
  it('a verbatim ambiguous date reaches the card as ISO with the check flag', () => {
    const card = make('create_client', { first_name: 'John', last_name: 'Doe', date_of_birth: '2/3/1943' })!
    expect(field(card, 'date_of_birth')).toMatchObject({ value: '1943-02-03', flag: 'check' })
  })

  it('lists the two read tools, six write tools and the steps note, nothing that deletes, emails or changes status', () => {
    const names = TOOL_DEFINITIONS.map((t) => t.function.name).sort()
    expect(names).toEqual(
      ['add_note', 'add_task', 'create_case', 'create_client', 'create_eb3_case', 'get_record', 'note_remaining_steps', 'search_records', 'update_client'].sort()
    )
    expect(names.filter(isReadTool).sort()).toEqual(['get_record', 'search_records'])
    expect(names.filter(isWriteTool)).toHaveLength(6)
    expect(isWriteTool('note_remaining_steps') || isReadTool('note_remaining_steps')).toBe(false)
    expect(names.join(' ')).not.toMatch(/delete|status|stage|email|payment|send/)
  })

  it('never offers SSN or passport to the model', () => {
    expect(JSON.stringify(TOOL_DEFINITIONS)).not.toMatch(/ssn|passport/i)
  })

  it('every definition is a function with an object schema', () => {
    for (const t of TOOL_DEFINITIONS) {
      expect(t.type).toBe('function')
      expect(t.function.parameters).toMatchObject({ type: 'object' })
    }
  })
})

describe('toCard', () => {
  it('builds a create_client card with normalized values and no id on the card ref', () => {
    const card = make('create_client', {
      first_name: 'Lan',
      last_name: 'Nguyen',
      phone: '713 555 0100',
      email: 'LAN@Gmail.com',
      date_of_birth: '1990-04-03',
      marital_status: 'Married',
    })!
    expect(card).toMatchObject({ id: 'card-1', type: 'create_client', title: 'New client' })
    expect(card.recordRef).toBeUndefined()
    expect(field(card, 'email')?.value).toBe('lan@gmail.com')
    expect(field(card, 'marital_status')).toMatchObject({ value: 'married', type: 'enum' })
    expect(field(card, 'first_name')?.required).toBe(true)
    expect(field(card, 'date_of_birth')?.required).toBe(true)
  })

  it('keeps an unreadable value blank and flags it instead of inventing one', () => {
    const card = make('create_client', { first_name: 'Lan', last_name: 'N', phone: 'call me', date_of_birth: '31/31/1990' })!
    expect(field(card, 'phone')).toMatchObject({ value: '', flag: 'invalid', raw: 'call me' })
    expect(field(card, 'date_of_birth')).toMatchObject({ value: '', flag: 'invalid' })
  })

  it('flags an ambiguous US-style date for checking', () => {
    const card = make('create_client', { first_name: 'Lan', last_name: 'N', date_of_birth: '3/4/1990' })!
    expect(field(card, 'date_of_birth')).toMatchObject({ value: '1990-03-04', flag: 'check' })
  })

  it('ignores SSN, passport and any unknown key', () => {
    const card = make('create_client', {
      first_name: 'Lan',
      last_name: 'N',
      ssn: '123-45-6789',
      passport_number: 'C1234567',
      source_lead_id: ID,
      notes: 'x',
    })!
    const keys = card.fields.map((f) => f.key)
    expect(keys).not.toContain('ssn')
    expect(keys).not.toContain('passport_number')
    expect(keys).not.toContain('source_lead_id')
    expect(JSON.stringify(card)).not.toMatch(/123-45-6789|C1234567/)
  })

  it('returns null for unknown or forged tool names and non-object arguments', () => {
    expect(make('delete_client', { client_id: ID })).toBeNull()
    expect(make('change_case_status', { id: ID, status: 'approved' })).toBeNull()
    expect(make('search_records', { query: 'x' })).toBeNull()
    expect(make('create_client', 'oops')).toBeNull()
    expect(make('create_client', null)).toBeNull()
    expect(make('__proto__', {})).toBeNull()
  })

  it('update_client only offers phone, email, A-Number, for the given client', () => {
    const card = make('update_client', { client_id: ID, fields: { phone: '713-555-0100', ssn: '1', first_name: 'Evil' } })!
    expect(card.recordRef).toEqual({ kind: 'client', id: ID })
    expect(card.fields.map((f) => f.key)).toEqual(['phone'])
    expect(make('update_client', { client_id: 'nope', fields: { phone: '713-555-0100' } })).toBeNull()
    expect(make('update_client', { client_id: ID, fields: {} })).toBeNull()
    expect(make('update_client', { client_id: ID })).toBeNull()
  })

  it('create_case needs a real client id and offers a form type', () => {
    const card = make('create_case', { client_id: ID, form_type: 'n400' })!
    expect(card.recordRef).toEqual({ kind: 'client', id: ID })
    expect(field(card, 'form_type')).toMatchObject({ value: 'n400', type: 'enum' })
    expect(field(card, 'form_type')?.options).toContain('i485')
    expect(make('create_case', { client_id: 'x', form_type: 'n400' })).toBeNull()
    expect(field(make('create_case', { client_id: ID, form_type: 'bogus' })!, 'form_type')).toMatchObject({ value: '', flag: 'invalid' })
  })

  it('create_eb3_case validates path and category', () => {
    const card = make('create_eb3_case', { client_id: ID, path: 'vn_consular', category: 'EB3_OW', employer_name: 'Acme' })!
    expect(card.fields.map((f) => [f.key, f.value])).toEqual([
      ['path', 'vn_consular'],
      ['category', 'EB3_OW'],
      ['employer_name', 'Acme'],
    ])
    expect(field(make('create_eb3_case', { client_id: ID, path: 'mars', category: 'EB3' })!, 'path')).toMatchObject({ value: '', flag: 'invalid' })
  })

  it('add_task validates title and date and links a record only with both kind and id', () => {
    const card = make('add_task', { title: ' Gọi anh Minh ', due_on: '2026-12-18', record_kind: 'client', record_id: ID })!
    expect(card.recordRef).toEqual({ kind: 'client', id: ID })
    expect(field(card, 'title')?.value).toBe('Gọi anh Minh')
    expect(field(card, 'due_on')?.value).toBe('2026-12-18')
    expect(make('add_task', { title: 'x' })!.recordRef).toBeUndefined()
    expect(make('add_task', { title: 'x', record_kind: 'client' })).toBeNull()
    expect(make('add_task', { title: 'x', record_kind: 'lead', record_id: ID })).toBeNull()
    expect(field(make('add_task', { title: 'x', due_on: 'thứ 6' })!, 'due_on')).toMatchObject({ value: '', flag: 'invalid' })
  })

  it('add_note is for a client or a case only', () => {
    const card = make('add_note', { record_kind: 'case', record_id: ID, body: 'Khách hẹn gọi lại' })!
    expect(card.recordRef).toEqual({ kind: 'case', id: ID })
    expect(field(card, 'body')?.value).toBe('Khách hẹn gọi lại')
    expect(make('add_note', { record_kind: 'eb3', record_id: ID, body: 'x' })).toBeNull()
    expect(make('add_note', { record_kind: 'client', record_id: 'bad', body: 'x' })).toBeNull()
  })
})

describe('evaluateCard (server side re-check of what the browser sends)', () => {
  const values = (o: Record<string, string>) => o

  it('accepts a complete client and returns normalized values', () => {
    const r = evaluateCard('create_client', values({ first_name: ' Lan ', last_name: 'Nguyen', date_of_birth: '1990-04-03', email: 'A@B.co' }), null)
    expect(r).toEqual({
      ok: true,
      values: { first_name: 'Lan', last_name: 'Nguyen', date_of_birth: '1990-04-03', email: 'a@b.co' },
    })
  })

  it('rejects missing required fields and bad values with a reason', () => {
    expect(evaluateCard('create_client', values({ first_name: 'Lan', last_name: 'N' }), null)).toMatchObject({ ok: false, error: expect.stringContaining('Date of birth') })
    expect(evaluateCard('create_client', values({ first_name: 'Lan', last_name: 'N', date_of_birth: '1990-04-03', phone: 'abc' }), null)).toMatchObject({ ok: false })
    expect(evaluateCard('add_task', values({ title: '' }), null)).toMatchObject({ ok: false })
  })

  it('drops keys that are not on the card spec (SSN, passport, status)', () => {
    const r = evaluateCard('create_client', values({ first_name: 'Lan', last_name: 'N', date_of_birth: '1990-04-03', ssn: '123-45-6789', passport_number: 'C1', status: 'approved' }), null)
    expect(r).toEqual({ ok: true, values: { first_name: 'Lan', last_name: 'N', date_of_birth: '1990-04-03' } })
  })

  it('needs a valid record ref when the type has one, and the right kind', () => {
    expect(evaluateCard('create_case', values({ form_type: 'n400' }), null)).toMatchObject({ ok: false })
    expect(evaluateCard('create_case', values({ form_type: 'n400' }), { kind: 'case', id: ID })).toMatchObject({ ok: false })
    expect(evaluateCard('create_case', values({ form_type: 'n400' }), { kind: 'client', id: 'bad' })).toMatchObject({ ok: false })
    expect(evaluateCard('create_case', values({ form_type: 'n400' }), { kind: 'client', id: ID })).toMatchObject({ ok: true })
    expect(evaluateCard('add_note', values({ body: 'x' }), { kind: 'eb3', id: ID })).toMatchObject({ ok: false })
  })

  it('a create_client card must not carry a record ref', () => {
    expect(evaluateCard('create_client', values({ first_name: 'L', last_name: 'N', date_of_birth: '1990-04-03' }), { kind: 'client', id: ID })).toMatchObject({ ok: false })
  })

  it('update_client skips blanks and refuses an empty change', () => {
    expect(evaluateCard('update_client', values({ phone: '', email: 'x@y.co' }), { kind: 'client', id: ID })).toEqual({ ok: true, values: { email: 'x@y.co' } })
    expect(evaluateCard('update_client', values({ phone: '' }), { kind: 'client', id: ID })).toMatchObject({ ok: false })
  })

  it('rejects a task link kind that is not client, case or eb3', () => {
    expect(evaluateCard('add_task', values({ title: 'x' }), { kind: 'lead' as never, id: ID })).toMatchObject({ ok: false })
    expect(evaluateCard('add_task', values({ title: 'x' }), null)).toEqual({ ok: true, values: { title: 'x' } })
  })

  it('rejects an unknown card type', () => {
    expect(evaluateCard('change_status' as never, values({}), null)).toMatchObject({ ok: false })
  })
})

describe('toCard date order', () => {
  const args = { first_name: 'John', last_name: 'Doe', date_of_birth: '2/3/1943' }
  it('reads day/month for Vietnamese staff and keeps the check flag', () => {
    const card = toCard(call('create_client', args), () => 'c', 'DMY')!
    expect(field(card, 'date_of_birth')).toMatchObject({ value: '1943-03-02', flag: 'check' })
  })
  it('keeps month/day for English', () => {
    const card = toCard(call('create_client', args), () => 'c', 'MDY')!
    expect(field(card, 'date_of_birth')).toMatchObject({ value: '1943-02-03', flag: 'check' })
  })
})
