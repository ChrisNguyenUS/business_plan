import type { SupabaseClient } from '@supabase/supabase-js'
import type { Result } from '@/lib/jobs/types'
import { checkFile, storagePath, type FileMime } from './documents'

export interface StaffUploadDeps {
  storage: Pick<SupabaseClient, 'storage'>
  record: (
    caseId: string,
    requestId: string,
    file: { fileId: string; mimeType: string; fileName: string; sizeBytes: number }
  ) => Promise<Result<null>>
  newId?: () => string
  pathFor?: (ownerId: string, requestId: string, fileId: string, mime: FileMime) => string
}

/** Browser → private bucket (staff policy from 019/033), then the server records the version. EB-3 path by default. */
export async function uploadStaffFile(deps: StaffUploadDeps, caseId: string, requestId: string, file: File): Promise<Result<null>> {
  const checked = checkFile(file)
  if (!checked.ok) return checked
  const fileId = (deps.newId ?? (() => crypto.randomUUID()))()
  const path = (deps.pathFor ?? storagePath)(caseId, requestId, fileId, checked.value)
  const { error } = await deps.storage.storage.from('documents').upload(path, file, { contentType: checked.value, upsert: false })
  if (error) return { ok: false, error: `Upload failed: ${error.message}` }
  return deps.record(caseId, requestId, { fileId, mimeType: checked.value, fileName: file.name, sizeBytes: file.size })
}
