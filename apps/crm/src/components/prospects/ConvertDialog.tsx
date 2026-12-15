'use client'

import { useState, useTransition } from 'react'
import { convertProspect } from '@/actions/convert'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import type { ConvertResult, Prospect } from '@/lib/crm/types'
import { vi } from '@/i18n/vi'

const field = 'min-h-11 w-full rounded-md border bg-white px-3 text-base'

// No guessing Họ/Tên from full_name: names go into legal records (EB-3), and
// compound or reversed names are common. The sale types both, seeing full_name.
export function ConvertDialog({ prospect, open, onOpenChange, onConverted }: { prospect: Prospect; open: boolean; onOpenChange: (o: boolean) => void; onConverted: (r: ConvertResult) => void }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={vi.convert.title} className="max-h-[90dvh] max-w-md overflow-y-auto">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            startTransition(async () => {
              setError('')
              setFieldErrors({})
              try {
                const r = await convertProspect(prospect.id, form)
                if (!r.ok) {
                  setError(r.error)
                  setFieldErrors(r.fieldErrors ?? {})
                  return
                }
                onConverted(r.value)
                onOpenChange(false)
              } catch {
                setError(vi.errors.network)
              }
            })
          }}
        >
          <p className="text-sm text-neutral-600">{vi.convert.help}</p>
          <p className="text-sm font-semibold">{vi.convert.applicant}</p>
          <p className="rounded-md bg-neutral-50 p-2 text-sm">{vi.convert.fullNameHint(prospect.full_name)}</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.convert.lastName} *
              <input name="last_name" required maxLength={100} autoComplete="off" className={field} />
              {fieldErrors.last_name && <span className="text-xs text-red-600">{fieldErrors.last_name}</span>}
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              {vi.convert.firstName} *
              <input name="first_name" required maxLength={100} autoComplete="off" className={field} />
              {fieldErrors.first_name && <span className="text-xs text-red-600">{fieldErrors.first_name}</span>}
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.convert.dob} *
            <input type="date" name="dob" required min="1900-01-01" className={field} />
            {fieldErrors.dob && <span className="text-xs text-red-600">{fieldErrors.dob}</span>}
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {vi.convert.path} *
            <select name="path" defaultValue={prospect.residence === 'us' ? 'us_aos' : 'vn_consular'} className={field}>
              <option value="vn_consular">{vi.convert.vn_consular}</option>
              <option value="us_aos">{vi.convert.us_aos}</option>
            </select>
          </label>
          <p className="rounded-md bg-sky-50 p-3 text-sm text-sky-900">{vi.convert.info}</p>
          {error && <p className="text-sm font-medium text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => onOpenChange(false)} className="min-h-11 rounded-md border bg-white px-4 text-sm font-medium">{vi.form.cancel}</button>
            <button type="submit" disabled={pending} className="min-h-11 rounded-md bg-violet-600 px-4 text-sm font-medium text-white disabled:opacity-60">
              {pending ? vi.form.saving : vi.convert.title}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
