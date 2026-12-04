'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import { updateFields } from '@/lib/eb3/eb3-db'
import { isClientField, isEb3Field, parseField } from '@/lib/inline/fields'
import { bulkSetCaseStatus, bulkSetEb3Stage } from '@/actions/bulk'
import type { BulkOutcome } from '@/lib/bulk/run'

// One field per call, from a fixed list, checked with the same rules the cell
// runs in the browser. RLS decides who may write; a refused update comes back
// as zero rows, which is reported instead of claimed as saved.

type Saved = Result<{ value: string | null }>

const text = (value: unknown) => (typeof value === 'string' ? value : '')

export async function saveClientField(id: unknown, field: unknown, value: unknown): Promise<Saved> {
  if (!isUuid(id)) return { ok: false, error: 'Unknown client.' }
  if (!isClientField(field)) return { ok: false, error: 'Unknown field.' }
  const parsed = parseField(field, text(value))
  if (!parsed.ok) return parsed

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('clients')
    .update({ [field]: parsed.value })
    .eq('id', id)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: 'Client not found or not editable.' }
  revalidatePath('/clients')
  revalidatePath(`/clients/${id}`)
  return { ok: true, value: { value: parsed.value } }
}

export async function saveEb3Field(id: unknown, field: unknown, value: unknown): Promise<Saved> {
  if (!isUuid(id)) return { ok: false, error: 'Unknown EB-3 case.' }
  if (!isEb3Field(field)) return { ok: false, error: 'Unknown field.' }
  const parsed = parseField(field, text(value))
  if (!parsed.ok) return parsed

  const result = await updateFields(await createClient(), id, { [field]: parsed.value })
  if (!result.ok) return result
  revalidatePath('/eb3')
  revalidatePath(`/eb3/${id}`)
  return { ok: true, value: { value: parsed.value } }
}

export async function saveReceiptNumber(caseId: unknown, formId: unknown, value: unknown): Promise<Saved> {
  if (!isUuid(caseId)) return { ok: false, error: 'Unknown case.' }
  if (!isUuid(formId)) return { ok: false, error: 'Unknown form.' }
  const parsed = parseField('receipt_number', text(value))
  if (!parsed.ok) return parsed

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('case_forms')
    .update({ receipt_number: parsed.value })
    .eq('id', formId)
    .eq('case_id', caseId)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: 'Form not found or not editable.' }
  revalidatePath('/cases')
  revalidatePath(`/cases/${caseId}`)
  return { ok: true, value: { value: parsed.value } }
}

/** One row through the bulk action: same checks, same revalidation. */
function single(result: Result<BulkOutcome>, value: string): Saved {
  if (!result.ok) return result
  const skip = result.value.skipped[0]
  if (skip) return { ok: false, error: skip.reason }
  return { ok: true, value: { value } }
}

export async function saveCaseStatus(id: unknown, status: unknown): Promise<Saved> {
  return single(await bulkSetCaseStatus([id], status), String(status))
}

export async function saveEb3Stage(id: unknown, stage: unknown): Promise<Saved> {
  return single(await bulkSetEb3Stage([id], stage), String(stage))
}
