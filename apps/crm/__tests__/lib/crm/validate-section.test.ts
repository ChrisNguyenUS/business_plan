// apps/crm/__tests__/lib/crm/validate-section.test.ts
import { parseChildren, parseProspectSection } from '@/lib/crm/validate'

const TODAY = '2026-12-18'

describe('parseChildren', () => {
  it('keeps name, date of birth or age', () => {
    const r = parseChildren(JSON.stringify([{ name: ' An ', dob: '2007-01-01', age: '' }, { name: '', dob: '', age: '13' }]), TODAY)
    expect(r).toEqual({ ok: true, value: [{ name: 'An', dob: '2007-01-01', age: null }, { name: null, dob: null, age: 13 }] })
  })
  it('treats an empty value as no children', () => {
    expect(parseChildren('', TODAY)).toEqual({ ok: true, value: [] })
  })
  it('refuses a row without date or age, a future or impossible date, an age over 60', () => {
    for (const row of [{ dob: '', age: '' }, { dob: '2027-01-01' }, { dob: '2020-02-30' }, { age: '61' }, { dob: '1960-01-01' }]) {
      const r = parseChildren(JSON.stringify([row]), TODAY)
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.fieldErrors).toHaveProperty(['children.0'])
    }
  })
  it('caps the list at 15 and rejects garbage', () => {
    expect(parseChildren(JSON.stringify(Array.from({ length: 16 }, () => ({ age: 1 }))), TODAY).ok).toBe(false)
    expect(parseChildren('{nope', TODAY).ok).toBe(false)
  })
})

describe('parseProspectSection', () => {
  it('contact: only the contact columns, name required', () => {
    const r = parseProspectSection('contact', { full_name: 'Hương', phone: '0777 161 914', email: '', facebook_name: 'Huong Do', facebook_url: 'facebook.com/huong', source: 'tiktok' }, TODAY)
    expect(r).toEqual({ ok: true, value: { full_name: 'Hương', phone: '0777 161 914', email: null, facebook_name: 'Huong Do', facebook_url: 'https://facebook.com/huong' } })
    const bad = parseProspectSection('contact', { full_name: '' }, TODAY)
    expect(!bad.ok && bad.fieldErrors?.full_name).toBeTruthy()
  })
  it('source: source and detail, never the owner', () => {
    const r = parseProspectSection('source', { source: 'referral', source_detail: 'chị Lan', owner_id: '22222222-2222-4222-8222-222222222222' }, TODAY)
    expect(r).toEqual({ ok: true, value: { source: 'referral', source_detail: 'chị Lan' } })
    expect(parseProspectSection('source', { source: 'nope' }, TODAY).ok).toBe(false)
  })
  it('family: personal fields plus children', () => {
    const r = parseProspectSection('family', { birth_year: '1972', residence: 'vn', city: '', state_region: '', has_spouse: 'true', children: JSON.stringify([{ dob: '2007-01-01' }]) }, TODAY)
    expect(r).toEqual({ ok: true, value: { birth_year: 1972, residence: 'vn', city: null, state_region: null, has_spouse: true, children: [{ name: null, dob: '2007-01-01', age: null }] } })
  })
})
