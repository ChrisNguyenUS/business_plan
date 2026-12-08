'use client'

import { Button } from '@/components/ui/button'
import { Save } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { createClient_, updateClient } from '@/actions/clients'
import { addressCountry } from '@/lib/clients/address'
import { FillFromNote } from './FillFromNote'

interface Props {
  defaultValues?: Record<string, any>
  clientId?: string
  /** Convert to Client: posted as source_lead_id so the client remembers its lead. */
  sourceLeadId?: string
  /** Server says AI is configured: shows "Fill from note" (pages pass isAiConfigured()). */
  aiEnabled?: boolean
}

function Field({
  label,
  name,
  type = 'text',
  defaultValue,
  required,
  placeholder,
  hint,
  pattern,
  title,
}: {
  label: string
  name: string
  type?: string
  defaultValue?: string
  required?: boolean
  placeholder?: string
  hint?: string
  pattern?: string
  title?: string
}) {
  return (
    <div>
      <label htmlFor={name} className="block text-xs font-medium text-fg-secondary mb-1.5">
        {label} {required && <span className="text-red-400">*</span>}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        pattern={pattern}
        title={title}
        defaultValue={defaultValue ?? ''}
        required={required}
        placeholder={placeholder}
        className="h-8 w-full rounded-md border border-line bg-background px-2.5 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
      />
      {hint && <p className="mt-1 text-[11px] text-fg-tertiary">{hint}</p>}
    </div>
  )
}

function SelectField({
  label,
  name,
  defaultValue,
  options,
  blankLabel = '— Select —',
}: {
  label: string
  name: string
  defaultValue?: string
  options: { value: string; label: string }[]
  blankLabel?: string
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-fg-secondary mb-1.5">
        {label}
      </label>
      <select
        name={name}
        defaultValue={defaultValue ?? ''}
        className="h-8 w-full rounded-md border border-line bg-background px-2.5 text-sm text-fg outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        <option value="">{blankLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

function SectionHeader({ title }: { title: string }) {
  return (
    <h3 className="text-sm font-medium text-fg border-b border-line pb-3 mb-5">
      {title}
    </h3>
  )
}

export function ClientForm({ defaultValues, clientId, sourceLeadId, aiEnabled }: Props) {
  const formRef = useRef<HTMLFormElement>(null)
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const d = defaultValues ?? {}
  const addr = (d.address as Record<string, string>) ?? {}
  // An address abroad has a country; U.S. addresses leave it empty (lib/clients/address.ts).
  const [abroad, setAbroad] = useState(addressCountry(d.address) !== '')

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setError('')
    const formData = new FormData(e.currentTarget)

    try {
      if (clientId) {
        await updateClient(clientId, formData)
        router.push(`/clients/${clientId}`)
      } else {
        const { id, alreadyConverted } = await createClient_(formData)
        router.push(alreadyConverted ? `/clients/${id}?already=1` : `/clients/${id}`)
      }
    } catch (err: any) {
      setError(err.message ?? 'Something went wrong')
      setSaving(false)
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-10 max-w-3xl">
      {aiEnabled && <FillFromNote formRef={formRef} onAbroad={setAbroad} />}
      {sourceLeadId && <input type="hidden" name="source_lead_id" value={sourceLeadId} />}
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
          <p className="text-sm text-red-600 font-medium">{error}</p>
        </div>
      )}

      {/* Personal Information */}
      <section>
        <SectionHeader title="Personal Information" />
        <div className="grid grid-cols-3 gap-4 mb-4">
          <Field label="First Name" name="first_name" defaultValue={d.first_name} required />
          <Field label="Middle Name" name="middle_name" defaultValue={d.middle_name} />
          <Field label="Last Name" name="last_name" defaultValue={d.last_name} required />
        </div>
        <div className="grid grid-cols-2 gap-4 mb-4">
          <Field
            label="Date of Birth"
            name="date_of_birth"
            type="date"
            defaultValue={d.date_of_birth}
            required
          />
          <Field
            label="Country of Birth"
            name="country_of_birth"
            defaultValue={d.country_of_birth}
          />
        </div>
        <div className="grid grid-cols-3 gap-4 mb-4">
          <Field label="Citizenship" name="citizenship_country" defaultValue={d.citizenship_country} />
          <Field
            label="Passport Number"
            name="passport_number"
            defaultValue={d.passport_number}
            pattern="\s*(?:[A-Za-z0-9][\s\-]*){5,20}"
            title="5 to 20 letters or digits"
            hint="EB-3 clients see only the last 4 characters and the expiry date."
          />
          <Field label="Passport Expiry" name="passport_expires_on" type="date" defaultValue={d.passport_expires_on} />
        </div>
        <div className="grid grid-cols-2 gap-4 mb-4">
          <Field
            label="A-Number (Alien Registration)"
            name="a_number"
            defaultValue={d.a_number}
            placeholder="A000000000"
            hint="Format: A followed by 9 digits"
          />
          <Field
            label="Social Security Number"
            name="ssn"
            defaultValue={d.ssn}
            placeholder="XXX-XX-XXXX"
            hint="Stored encrypted at rest"
          />
        </div>
        <SelectField
          label="Marital Status"
          name="marital_status"
          defaultValue={d.marital_status}
          options={[
            { value: 'single', label: 'Single' },
            { value: 'married', label: 'Married' },
            { value: 'divorced', label: 'Divorced' },
            { value: 'widowed', label: 'Widowed' },
            { value: 'separated', label: 'Separated' },
          ]}
        />
      </section>

      {/* Contact Information */}
      <section>
        <SectionHeader title="Contact Information" />
        <div className="grid grid-cols-2 gap-4">
          <Field
            label="Phone"
            name="phone"
            type="tel"
            defaultValue={d.phone}
            placeholder="(713) 555-1234"
          />
          <Field
            label="Email"
            name="email"
            type="email"
            defaultValue={d.email}
            placeholder="client@email.com"
          />
          <SelectField
            label="Preferred language"
            name="preferred_language"
            defaultValue={d.preferred_language ?? ''}
            blankLabel="—"
            options={[
              { value: 'vi', label: 'Tiếng Việt' },
              { value: 'en', label: 'English' },
            ]}
          />
        </div>
      </section>

      {/* Current Address */}
      <section>
        <SectionHeader title="Current Address" />
        <label className="mb-4 flex w-fit items-center gap-2 text-sm text-fg-secondary">
          <input
            type="checkbox"
            name="address_abroad"
            checked={abroad}
            onChange={(e) => setAbroad(e.target.checked)}
            className="size-4 accent-brand"
          />
          Outside the U.S.
        </label>
        <div className="mb-4">
          <Field
            label="Street Address"
            name="address_street"
            defaultValue={addr.street}
            placeholder={abroad ? 'Room 202, 1-28 Kamimatsu-cho' : '1234 Main St, Apt 5'}
          />
        </div>
        <div className={`grid gap-4 ${abroad ? 'grid-cols-4' : 'grid-cols-3'}`}>
          <Field
            label="City"
            name="address_city"
            defaultValue={addr.city}
            placeholder={abroad ? 'Osaka' : 'Houston'}
          />
          <Field
            label={abroad ? 'Province / Region' : 'State'}
            name="address_state"
            defaultValue={addr.state}
            placeholder={abroad ? 'Osaka-fu' : 'TX'}
          />
          <Field
            label={abroad ? 'Postal Code' : 'ZIP Code'}
            name="address_zip"
            defaultValue={addr.zip}
            placeholder={abroad ? '530-0001' : '77001'}
          />
          {abroad && (
            <Field
              label="Country"
              name="address_country"
              defaultValue={addressCountry(d.address)}
              placeholder="Japan"
              required
            />
          )}
        </div>
      </section>

      {/* Notes */}
      <section>
        <SectionHeader title="Notes" />
        <div>
          <label className="block text-xs font-medium text-fg-secondary mb-1.5">
            Internal Notes
          </label>
          <textarea
            name="notes"
            rows={4}
            defaultValue={d.notes ?? ''}
            placeholder="Any additional notes about this client..."
            className="w-full rounded-md border border-line bg-background px-2.5 py-2 text-sm text-fg outline-none placeholder:text-fg-tertiary focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring/30 resize-none"
          />
        </div>
      </section>

      {/* Actions */}
      <div className="flex gap-3 pt-4 border-t border-line">
        <Button type="submit" disabled={saving}>
          {saving ? (
            <>
              <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              Saving...
            </>
          ) : (
            <>
              <Save className="size-4" aria-hidden />
              {clientId ? 'Save Changes' : 'Create Client'}
            </>
          )}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
