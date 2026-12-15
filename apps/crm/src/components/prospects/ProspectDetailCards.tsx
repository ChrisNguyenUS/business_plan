'use client'

import { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { ProspectForm } from './ProspectForm'
import type { Prospect, TeamMember } from '@/lib/crm/types'
import { ageFromBirthYear, ageOutCheckChildren, totalApplicants } from '@/lib/crm/family'
import { vi } from '@/i18n/vi'

const card = 'rounded-xl border border-neutral-200 bg-white p-4'

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="flex justify-between gap-4 py-1 text-sm">
      <dt className="text-neutral-500">{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  )
}

export function ProspectDetailCards({ prospect: p, team, meId, isAdmin, readOnly }: { prospect: Prospect; team: TeamMember[]; meId: string | null; isAdmin: boolean; readOnly: boolean }) {
  const [editing, setEditing] = useState(false)
  if (editing) {
    return (
      <section className={card}>
        <h2 className="mb-3 font-semibold">{vi.form.editTitle}</h2>
        <ProspectForm mode="edit" team={team} meId={meId} isAdmin={isAdmin} initial={p} onDone={() => setEditing(false)} />
      </section>
    )
  }
  const age = ageFromBirthYear(p.birth_year, new Date())
  const ageCheck = ageOutCheckChildren(p.children_ages)
  return (
    <>
      <section className={card}>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">{vi.detail.info}</h2>
          {!readOnly && <button type="button" onClick={() => setEditing(true)} className="min-h-11 px-2 text-sm font-medium text-violet-700 hover:text-violet-800">{vi.detail.edit}</button>}
        </div>
        <dl>
          <Row label={vi.form.phone} value={p.phone} />
          <Row label={vi.form.email} value={p.email} />
          <Row label={vi.form.facebookName} value={p.facebook_name} />
          <Row label={vi.form.facebookUrl} value={p.facebook_url && <a href={p.facebook_url} target="_blank" rel="noopener noreferrer" className="text-violet-700 underline">Facebook</a>} />
          <Row label={vi.form.birthYear} value={p.birth_year && `${p.birth_year} (${vi.detail.age(age!)})`} />
          <Row label={vi.form.city} value={[p.city, p.state_region].filter(Boolean).join(', ')} />
          <Row label={vi.form.residence} value={p.residence && vi.residence[p.residence]} />
          <Row label={vi.form.source} value={p.source && `${vi.source[p.source]}${p.source_detail ? ` — ${p.source_detail}` : ''}`} />
        </dl>
      </section>
      <section className={card}>
        <h2 className="mb-2 font-semibold">{vi.detail.family} ({vi.detail.applicants(totalApplicants(p.has_spouse, p.children_ages))})</h2>
        <dl>
          <Row label={vi.form.hasSpouse} value={p.has_spouse ? 'Có' : 'Không'} />
          <Row label="Con" value={p.children_ages.length ? p.children_ages.map((a) => `${a} tuổi`).join(', ') : 'Không'} />
        </dl>
        {ageCheck.map((a, i) => (
          <p key={`${a}-${i}`} className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {vi.detail.ageOutCheck(a)}
          </p>
        ))}
      </section>
      {p.notes && (
        <section className={card}>
          <h2 className="mb-2 font-semibold">{vi.detail.notes}</h2>
          <p className="whitespace-pre-wrap text-sm">{p.notes}</p>
        </section>
      )}
    </>
  )
}
