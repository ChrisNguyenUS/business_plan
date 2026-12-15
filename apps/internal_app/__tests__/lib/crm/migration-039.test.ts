import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/039_crm_convert.sql'), 'utf8')
const body = /AS \$\$([\s\S]*?)\$\$;/.exec(sql)?.[1] ?? ''

describe('migration 039 convert', () => {
  it('is a definer function closed to anon and open to authenticated', () => {
    expect(sql).toMatch(/SECURITY DEFINER SET search_path = public/)
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.crm_convert_prospect\(uuid, text, text, date, text\) FROM PUBLIC, anon;/)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.crm_convert_prospect\(uuid, text, text, date, text\) TO authenticated;/)
  })

  it('checks is_crm_user before touching any table', () => {
    const guard = body.indexOf('IF NOT public.is_crm_user()')
    expect(guard).toBeGreaterThan(-1)
    for (const write of ['SELECT * INTO', 'INSERT INTO public.clients', 'INSERT INTO public.eb3_cases']) {
      expect(body.indexOf(write)).toBeGreaterThan(guard)
    }
  })

  it('locks the prospect row and returns the earlier result on a second call', () => {
    expect(body).toMatch(/FOR UPDATE;/)
    expect(body).toMatch(/IF v_row\.converted_client_id IS NOT NULL THEN[\s\S]*'already', true/)
  })

  it('raises the converting flag only around its own update', () => {
    const on = body.indexOf("set_config('crm.converting', 'on', true)")
    const upd = body.indexOf("SET stage = 'signed'")
    const off = body.indexOf("set_config('crm.converting', 'off', true)")
    expect(on).toBeGreaterThan(-1)
    expect(upd).toBeGreaterThan(on)
    expect(off).toBeGreaterThan(upd)
  })

  it('starts the EB-3 case at screening on a known path', () => {
    expect(body).toMatch(/p_path NOT IN \('vn_consular', 'us_aos'\)/)
    expect(body).toMatch(/VALUES \(v_client, 'screening', p_path\)/)
  })

  it('reuses the earlier client after an admin unsign instead of inserting a second one', () => {
    const lookup = body.indexOf('FROM public.clients WHERE source_prospect_id = p_prospect_id')
    const insert = body.indexOf('INSERT INTO public.clients')
    expect(lookup).toBeGreaterThan(-1)
    expect(insert).toBeGreaterThan(lookup)
    expect(body).toMatch(/FROM public\.eb3_cases WHERE client_id = v_client ORDER BY created_at DESC LIMIT 1/)
  })

  it('never sets the converting flag for longer than the transaction', () => {
    const calls = body.match(/set_config\('crm\.converting', '(on|off)', (true|false)\)/g) ?? []
    expect(calls.length).toBeGreaterThanOrEqual(2)
    for (const c of calls) expect(c).toMatch(/, true\)$/)
  })
})
