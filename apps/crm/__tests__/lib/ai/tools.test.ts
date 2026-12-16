import { CARD_TYPES } from '@/lib/ai/cards'
import { NOTE_STEPS_TOOL, READ_TOOLS, TOOL_DEFINITIONS, isMetaTool, isReadTool, isWriteTool } from '@/lib/ai/tools'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Schema = any

const byName = (n: string) => TOOL_DEFINITIONS.find((t) => t.function.name === n)!.function as { description: string; parameters: Schema }

describe('TOOL_DEFINITIONS', () => {
  it('has the 7 tools', () => {
    const names = TOOL_DEFINITIONS.map((t) => t.function.name).sort()
    expect(names).toEqual([...READ_TOOLS, ...CARD_TYPES, NOTE_STEPS_TOOL].sort())
    expect(names).toHaveLength(7)
  })
  it('classifies names', () => {
    expect(isReadTool('get_today')).toBe(true)
    expect(isWriteTool('log_interaction')).toBe(true)
    expect(isWriteTool('get_today')).toBe(false)
    expect(isMetaTool(NOTE_STEPS_TOOL)).toBe(true)
  })
  it('never offers signed', () => {
    expect(JSON.stringify(TOOL_DEFINITIONS)).not.toContain('"signed"')
    expect(byName('log_interaction').parameters.properties.stage.enum).not.toContain('signed')
  })
  it('log_interaction requires prospect and channel; shapes are typed', () => {
    const p = byName('log_interaction').parameters
    expect(p.required).toEqual(expect.arrayContaining(['prospect_id', 'channel']))
    expect(p.properties.topics).toMatchObject({ type: 'array' })
    expect(p.properties.appointment_at.description).toContain('YYYY-MM-DDTHH:mm')
    expect(p.properties.follow_up_at.description).toContain('YYYY-MM-DDTHH:mm')
    expect(p.properties.next_follow_up_on).toBeUndefined()
    const c = byName('create_prospect').parameters
    expect(c.required).toEqual(['full_name'])
    expect(c.properties.has_spouse.type).toBe('boolean')
    expect(c.properties.children_ages).toMatchObject({ type: 'array', items: { type: 'integer' } })
    expect(c.properties.source.enum).toContain('fb_ads')
    expect(byName('create_prospect').description).toContain('Facebook link')
  })
  it('update_prospect nests fields', () => {
    const p = byName('update_prospect').parameters
    expect(p.required).toEqual(['prospect_id', 'fields'])
    expect(p.properties.fields.properties.facebook_url).toBeDefined()
  })
  it('every schema forbids extra properties', () => {
    for (const t of TOOL_DEFINITIONS) expect((t.function.parameters as Schema).additionalProperties).toBe(false)
  })
})
