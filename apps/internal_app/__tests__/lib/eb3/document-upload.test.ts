import { uploadStaffFile } from '@/lib/eb3/document-upload'

const CASE = '11111111-1111-4111-8111-111111111111'
const REQ = '44444444-4444-4444-8444-444444444444'
const FILE = '55555555-5555-4555-8555-555555555555'

function deps(uploadError: string | null = null) {
  const upload = jest.fn(async () => ({ error: uploadError ? { message: uploadError } : null }))
  const record = jest.fn(async () => ({ ok: true as const, value: null }))
  return { upload, record, deps: { storage: { storage: { from: () => ({ upload }) } } as never, record, newId: () => FILE } }
}

it('uploads to the id-only path without overwriting, then records the version', async () => {
  const d = deps()
  const file = new File(['%PDF'], 'My Passport.pdf', { type: 'application/pdf' })
  expect(await uploadStaffFile(d.deps, CASE, REQ, file)).toEqual({ ok: true, value: null })
  expect(d.upload).toHaveBeenCalledWith(`eb3/${CASE}/${REQ}/${FILE}.pdf`, file, { contentType: 'application/pdf', upsert: false })
  expect(d.record).toHaveBeenCalledWith(CASE, REQ, { fileId: FILE, mimeType: 'application/pdf', fileName: 'My Passport.pdf', sizeBytes: 4 })
})

it('stops before uploading a wrong type, and reports a failed upload without recording', async () => {
  const bad = deps()
  expect(await uploadStaffFile(bad.deps, CASE, REQ, new File(['x'], 'a.heic', { type: 'image/heic' }))).toEqual({ ok: false, error: 'Only PDF, JPG or PNG files.' })
  expect(bad.upload).not.toHaveBeenCalled()
  const broken = deps('quota')
  expect(await uploadStaffFile(broken.deps, CASE, REQ, new File(['x'], 'a.png', { type: 'image/png' }))).toEqual({ ok: false, error: 'Upload failed: quota' })
  expect(broken.record).not.toHaveBeenCalled()
})

it('uploads to the path the caller builds (job documents)', async () => {
  const d = deps()
  const file = new File(['x'], 'cert.png', { type: 'image/png' })
  const pathFor = (owner: string, request: string, fileId: string) => `jobs/${owner}/${request}/${fileId}.png`
  expect(await uploadStaffFile({ ...d.deps, pathFor }, CASE, REQ, file)).toEqual({ ok: true, value: null })
  expect(d.upload).toHaveBeenCalledWith(`jobs/${CASE}/${REQ}/${FILE}.png`, file, { contentType: 'image/png', upsert: false })
})
