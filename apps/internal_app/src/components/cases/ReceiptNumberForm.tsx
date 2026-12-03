'use client'

import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { updateReceiptNumber } from '@/actions/cases'
import { isValidReceiptNumber } from '@/lib/utils'

interface FormWithReceipt {
  id: string
  form_type: string
  receipt_number: string | null
  current_uscis_status: string | null
}

export default function ReceiptNumberSection({
  forms,
}: {
  forms: FormWithReceipt[]
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [localForms, setLocalForms] = useState(forms)

  async function handleSave(formId: string) {
    if (!isValidReceiptNumber(value)) {
      setError('Format: 3 letters + 10 digits (e.g. IOE0912345678)')
      return
    }
    setLoading(true)
    try {
      await updateReceiptNumber(formId, value)
      setLocalForms((prev) =>
        prev.map((f) => (f.id === formId ? { ...f, receipt_number: value.trim().toUpperCase() } : f))
      )
      setEditingId(null)
      setValue('')
      setError('')
    } catch {
      setError('Failed to save')
    }
    setLoading(false)
  }

  const formsWithReceipt = localForms.filter((f) => f.receipt_number)
  const formsWithoutReceipt = localForms.filter((f) => !f.receipt_number)

  return (
    <section>
      <h4 className="text-xs font-medium text-fg-tertiary mb-3">
        Receipt Numbers
      </h4>
      <div className="space-y-3">
        {formsWithReceipt.map((form) => (
          <div key={form.id} className="bg-background p-4 rounded-lg border border-line">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium font-mono text-fg">{form.receipt_number}</span>
              <Chip tone="teal" className="uppercase">
                {form.form_type}
              </Chip>
            </div>
            <div className="flex items-center space-x-2">
              <RefreshCw className="size-3.5 text-primary" aria-hidden />
              <span className="text-xs font-medium text-fg-secondary">
                Status: {form.current_uscis_status || 'Checking...'}
              </span>
            </div>
          </div>
        ))}

        {formsWithoutReceipt.length > 0 && editingId ? (
          <div className="bg-surface-secondary p-4 rounded-lg space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-fg">
                Add for {localForms.find((f) => f.id === editingId)?.form_type.toUpperCase()}
              </span>
              <button onClick={() => { setEditingId(null); setError('') }} className="text-xs text-fg-secondary hover:text-fg">
                Cancel
              </button>
            </div>
            <input
              value={value}
              onChange={(e) => { setValue(e.target.value); setError('') }}
              placeholder="IOE0912345678"
              className="h-8 w-full rounded-md border border-line bg-background px-2.5 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
            <Button
              size="sm"
              className="w-full"
              onClick={() => handleSave(editingId)}
              disabled={loading || !value.trim()}
            >
              {loading ? 'Saving...' : 'Save Receipt Number'}
            </Button>
          </div>
        ) : (
          formsWithoutReceipt.length > 0 && (
            <div className="space-y-2">
              {formsWithoutReceipt.map((form) => (
                <button
                  key={form.id}
                  onClick={() => { setEditingId(form.id); setValue(''); setError('') }}
                  className="w-full py-2.5 text-fg-secondary text-xs font-medium rounded-lg border border-dashed border-line hover:border-brand hover:text-primary transition-colors"
                >
                  + Add Receipt Number for {form.form_type.toUpperCase()}
                </button>
              ))}
            </div>
          )
        )}

        {formsWithoutReceipt.length === 0 && formsWithReceipt.length === 0 && (
          <div className="p-4 text-center text-xs text-fg-secondary bg-surface-secondary rounded-lg">
            No forms added to this case.
          </div>
        )}
      </div>
    </section>
  )
}
