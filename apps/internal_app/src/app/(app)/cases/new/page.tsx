'use client'

import { Check, FolderOpen, FolderPlus, User, Users } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createCase } from '@/actions/cases'
import ClientLookup from '@/components/clients/ClientLookup'
import type { FormType } from '@/types'

const FORM_OPTIONS: Array<{
  id: FormType
  name: string
  category: string
  description: string
}> = [
  { id: 'n400', name: 'N-400', category: 'Citizenship', description: 'Application for Naturalization' },
  { id: 'i485', name: 'I-485', category: 'Green Card', description: 'Adjustment of Status' },
  { id: 'i130', name: 'I-130', category: 'Family', description: 'Petition for Alien Relative' },
  { id: 'i765', name: 'I-765', category: 'Work', description: 'Employment Authorization' },
  { id: 'i131', name: 'I-131', category: 'Travel', description: 'Application for Travel Document' },
  { id: 'i864', name: 'I-864', category: 'Support', description: 'Affidavit of Support' },
  { id: 'i693', name: 'I-693', category: 'Medical', description: 'Medical Examination' },
]

const PACKAGE_TEMPLATES: Array<{
  id: string
  name: string
  formIds: FormType[]
}> = [
  {
    id: 'marriage_greencard',
    name: 'Marriage-Based Green Card',
    formIds: ['i130', 'i485', 'i765', 'i131', 'i864', 'i693'],
  },
  {
    id: 'parent_greencard',
    name: 'Parent-Sponsored Green Card',
    formIds: ['i130', 'i485', 'i765', 'i131', 'i864', 'i693'],
  },
]

export default function NewCasePage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const prefillClientId = searchParams.get('clientId') ?? ''

  const [caseType, setCaseType] = useState<'simple' | 'package'>('simple')
  const [selectedForms, setSelectedForms] = useState<FormType[]>([])
  const [packageType, setPackageType] = useState('')
  const [primaryClientId, setPrimaryClientId] = useState(prefillClientId)
  const [secondaryClientId, setSecondaryClientId] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function toggleForm(id: FormType) {
    setSelectedForms((prev) =>
      prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]
    )
  }

  function applyPackageTemplate(templateId: string) {
    const pkg = PACKAGE_TEMPLATES.find((p) => p.id === templateId)
    if (pkg) {
      setSelectedForms(pkg.formIds)
      setPackageType(templateId)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!primaryClientId.trim()) {
      setError('Please enter a primary client ID')
      return
    }
    if (selectedForms.length === 0) {
      setError('Please select at least one form')
      return
    }

    setSaving(true)
    setError('')

    try {
      const formData = new FormData()
      formData.set('case_type', caseType)
      formData.set('primary_client_id', primaryClientId)
      formData.set('secondary_client_id', secondaryClientId)
      formData.set('package_type', packageType)
      formData.set('notes', notes)
      selectedForms.forEach((f) => formData.append('form_types', f))

      const caseId = await createCase(formData)
      router.push(`/cases/${caseId}`)
    } catch (err: any) {
      setError(err.message ?? 'Failed to create case')
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        icon={FolderOpen}
        title="New case"
        breadcrumb={[{ label: 'Cases', href: '/cases' }]}
        actions={<span className="text-xs text-fg-tertiary">Open a new immigration case</span>}
      />
    <div className="space-y-6 max-w-3xl">

      <form onSubmit={handleSubmit} className="space-y-8">
        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-sm text-red-600 font-medium">{error}</p>
          </div>
        )}

        {/* Case Type */}
        <div className="bg-background rounded-lg p-6 border border-line">
          <h3 className="text-sm font-medium text-fg mb-4 pb-3 border-b border-line">
            Case Type
          </h3>
          <div className="grid grid-cols-2 gap-3">
            {[
              { value: 'simple', label: 'Simple Case', desc: 'One client, one or more forms', icon: User },
              { value: 'package', label: 'Package Case', desc: 'Petitioner + beneficiary, bundled forms', icon: Users },
            ].map((type) => (
              <button
                key={type.value}
                type="button"
                onClick={() => setCaseType(type.value as 'simple' | 'package')}
                className={`flex items-start gap-4 p-4 rounded-lg border-2 transition-all text-left ${
                  caseType === type.value ? 'border-brand bg-brand-soft' : 'border-line bg-surface-secondary'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                    caseType === type.value ? 'bg-brand-soft text-brand' : 'bg-muted text-fg-tertiary'
                  }`}
                >
                  <type.icon className="size-5" strokeWidth={1.6} aria-hidden />
                </div>
                <div>
                  <p className="text-sm font-semibold text-fg">{type.label}</p>
                  <p className="text-xs text-fg-secondary mt-0.5">{type.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Clients */}
        <div className="bg-background rounded-lg p-6 border border-line">
          <h3 className="text-sm font-medium text-fg mb-4 pb-3 border-b border-line">
            {caseType === 'package' ? 'Clients (Petitioner + Beneficiary)' : 'Client'}
          </h3>
          <div className="space-y-4">
            <ClientLookup
              title="Identify the Client"
              description="Search for an existing client in the MOS database or create a new profile to continue."
              value={primaryClientId}
              onChange={(id: string) => setPrimaryClientId(id)}
            />
            {caseType === 'package' && (
              <ClientLookup
                title="Identify the Client"
                description="Search for an existing client in the MOS database or create a new profile to continue."
                value={secondaryClientId}
                onChange={(id: string) => setSecondaryClientId(id)}
              />
            )}
          </div>
        </div>

        {/* Forms */}
        <div className="bg-background rounded-lg p-6 border border-line">
          <h3 className="text-sm font-medium text-fg mb-4 pb-3 border-b border-line">
            Form Selection
          </h3>

          {caseType === 'package' && (
            <div className="mb-5">
              <p className="text-xs font-medium text-fg-secondary mb-3">
                Package Templates
              </p>
              <div className="flex gap-2 flex-wrap">
                {PACKAGE_TEMPLATES.map((pkg) => (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => applyPackageTemplate(pkg.id)}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold border-2 transition-all ${
                      packageType === pkg.id ? 'border-brand bg-brand-soft text-primary' : 'border-line text-fg-secondary'
                    }`}
                  >
                    {pkg.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="text-xs font-medium text-fg-secondary mb-3">
            Individual Forms
          </p>
          <div className="grid grid-cols-2 gap-2">
            {FORM_OPTIONS.map((form) => {
              const selected = selectedForms.includes(form.id)
              return (
                <button
                  key={form.id}
                  type="button"
                  onClick={() => toggleForm(form.id)}
                  className={`flex items-center gap-3 p-3 rounded-lg border transition-all text-left ${
                    selected ? 'border-brand bg-brand-soft' : 'border-line'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded flex items-center justify-center shrink-0 border-2 transition-all ${
                      selected ? 'bg-brand border-brand' : 'border-line-strong'
                    }`}
                  >
                    {selected && (
                      <Check className="size-3 text-white" aria-hidden />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-fg">{form.name}</p>
                    <p className="text-[11px] text-fg-tertiary">{form.description}</p>
                  </div>
                </button>
              )
            })}
          </div>
          {selectedForms.length > 0 && (
            <p className="mt-3 text-xs text-primary font-semibold">
              {selectedForms.length} form{selectedForms.length !== 1 ? 's' : ''} selected:{' '}
              {selectedForms.map((f) => f.toUpperCase()).join(', ')}
            </p>
          )}
        </div>

        {/* Notes */}
        <div className="bg-background rounded-lg p-6 border border-line">
          <h3 className="text-sm font-medium text-fg mb-4 pb-3 border-b border-line">
            Notes
          </h3>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="Any initial notes about this case..."
            className="w-full rounded-md border border-line bg-background px-2.5 py-2 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30 resize-none"
          />
        </div>

        {/* Actions */}
        <div className="flex gap-3">
          <Button type="submit" disabled={saving}>
            {saving ? (
              <>
                <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                Creating...
              </>
            ) : (
              <>
                <FolderPlus className="size-4" aria-hidden />
                Create Case
              </>
            )}
          </Button>
          <Button type="button" variant="outline" onClick={() => router.back()}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
    </>
  )
}
