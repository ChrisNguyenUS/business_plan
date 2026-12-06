'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/jobs/validation'
import type { Result } from '@/lib/jobs/types'
import * as docs from '@/lib/eb3/documents-db'
import { parseCategory } from '@/lib/eb3/documents'

// Admin-only by RLS (migration 027); staff get a readable refusal.

export async function getDocumentCategories() {
  return docs.listCategories(await createClient())
}

export async function saveDocumentCategory(id: string | null, formData: FormData): Promise<Result<null>> {
  const parsed = parseCategory(formData)
  if (!parsed.ok) return parsed
  const db = await createClient()
  if (id !== null && !isUuid(id)) return { ok: false, error: 'Unknown category.' }
  const result = id === null ? await docs.insertCategory(db, parsed.value) : await docs.updateCategory(db, id, parsed.value)
  if (result.ok) revalidatePath('/document-categories')
  return result
}

export async function archiveDocumentCategory(id: string, archived: boolean): Promise<Result<null>> {
  if (!isUuid(id)) return { ok: false, error: 'Unknown category.' }
  const result = await docs.setCategoryArchived(await createClient(), id, archived)
  if (result.ok) revalidatePath('/document-categories')
  return result
}
