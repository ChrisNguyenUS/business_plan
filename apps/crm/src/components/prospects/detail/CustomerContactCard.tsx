// apps/crm/src/components/prospects/detail/CustomerContactCard.tsx
'use client'

import { useContext, useState } from 'react'
import { Copy, ExternalLink, Link2, Mail, Phone, UserRound } from 'lucide-react'
import Link from 'next/link'
import { checkDuplicates } from '@/actions/prospects'
import { telHref } from '@/lib/crm/phone'
import type { Prospect } from '@/lib/crm/types'
import { TextInput } from '../FormControls'
import { LogOpenContext } from '../log-open'
import { copyText, EditRow, FormError, InfoRow, InlineEditActions, QuickAction, SectionCard, useSectionEdit } from './InlineEdit'
import { vi } from '@/i18n/vi'

type Draft = { full_name: string; phone: string; email: string; facebook_name: string; facebook_url: string }

const fromProspect = (p: Prospect): Draft => ({
  full_name: p.full_name, phone: p.phone ?? '', email: p.email ?? '', facebook_name: p.facebook_name ?? '', facebook_url: p.facebook_url ?? '',
})
const toForm = (d: Draft) => ({ ...d, full_name: d.full_name.trim(), phone: d.phone.trim(), email: d.email.trim(), facebook_name: d.facebook_name.trim(), facebook_url: d.facebook_url.trim() })

/** "https://www.facebook.com/an" → "facebook.com/an" for display. */
function shortUrl(u: string) {
  return u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
}

/** Section A — inline edit: Họ và tên, SĐT, Email, Facebook, Link Facebook. */
export function CustomerContactCard({ prospect: p, readOnly }: { prospect: Prospect; readOnly: boolean }) {
  const s = useSectionEdit(p.id, 'contact', () => fromProspect(p), toForm)
  const [dupes, setDupes] = useState<{ id: string; full_name: string }[]>([])
  const openLog = useContext(LogOpenContext)
  const d = s.draft
  const fe = s.fieldErrors

  /** Same duplicate warning as the new-customer form, only when a contact handle changed. */
  async function confirmDuplicates(): Promise<boolean> {
    if (dupes.length) return true // second click = "Vẫn lưu"
    const before = fromProspect(p)
    if (d.phone === before.phone && d.email === before.email && d.facebook_url === before.facebook_url) return true
    const found = await checkDuplicates(d.phone, d.facebook_url, p.id, d.email)
    setDupes(found)
    return found.length === 0
  }

  if (s.editing) {
    const err = (k: keyof Draft) => fe[k]
    const input = (k: keyof Draft, extra: React.ComponentProps<'input'> & { icon?: typeof Mail } = {}) => (
      <TextInput
        name={`contact-${k}`}
        error={err(k)}
        value={d[k]}
        onChange={(e) => { s.set(k, e.target.value); if (k !== 'full_name' && k !== 'facebook_name') setDupes([]) }}
        {...extra}
      />
    )
    return (
      <SectionCard icon={UserRound} title={vi.inline.contactTitle} canEdit editing onEdit={s.open} onClose={s.cancel}>
        <div onKeyDown={(e) => { if (e.key === 'Escape') s.cancel() }}>
          <EditRow label={vi.form.fullName} htmlFor="contact-full_name" required error={err('full_name')}>
            {input('full_name', { autoFocus: true, maxLength: 200, required: true, placeholder: vi.form.phFullName })}
          </EditRow>
          <EditRow label={vi.form.phone} htmlFor="contact-phone" error={err('phone')}>
            {input('phone', { type: 'tel', inputMode: 'tel', maxLength: 40, placeholder: vi.form.phPhone, icon: Phone })}
          </EditRow>
          <EditRow label={vi.form.email} htmlFor="contact-email" error={err('email')}>
            {input('email', { type: 'email', maxLength: 200, placeholder: vi.form.phEmail, icon: Mail })}
          </EditRow>
          <EditRow label={vi.inline.facebook} htmlFor="contact-facebook_name" error={err('facebook_name')}>
            {input('facebook_name', { maxLength: 200, placeholder: vi.form.phFacebookName, icon: UserRound })}
          </EditRow>
          <EditRow label={vi.form.facebookUrl} htmlFor="contact-facebook_url" error={err('facebook_url')}>
            {input('facebook_url', { maxLength: 500, placeholder: vi.form.phFacebookUrl, icon: Link2 })}
          </EditRow>
        </div>
        {dupes.length > 0 && (
          <div role="alert" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p>{vi.inline.dupTitle}</p>
            <ul className="mt-1 list-disc pl-5">
              {dupes.map((x) => <li key={x.id}><Link href={`/prospects/${x.id}`} target="_blank" className="underline">{x.full_name}</Link></li>)}
            </ul>
          </div>
        )}
        <FormError message={s.error} />
        <InlineEditActions
          pending={s.pending}
          dirty={s.dirty && d.full_name.trim() !== ''}
          onCancel={s.cancel}
          onSave={() => s.save(confirmDuplicates)}
          saveLabel={dupes.length ? vi.inline.dupConfirm : vi.inline.save}
        />
      </SectionCard>
    )
  }

  return (
    <SectionCard icon={UserRound} title={vi.inline.contactTitle} canEdit={!readOnly} editing={false} onEdit={() => { setDupes([]); s.open() }} onClose={s.cancel}>
      <dl>
        <InfoRow label={vi.form.fullName} value={p.full_name} />
        <InfoRow
          label={vi.form.phone}
          value={p.phone}
          actions={p.phone && <>
            <QuickAction label={vi.inline.call} icon={Phone} href={telHref(p.phone)} onClick={openLog} />
            <QuickAction label={vi.inline.copy} icon={Copy} onClick={() => copyText(p.phone!)} />
          </>}
        />
        <InfoRow
          label={vi.form.email}
          value={p.email}
          actions={p.email && <>
            <QuickAction label={vi.inline.sendEmail} icon={Mail} href={`mailto:${p.email}`} />
            <QuickAction label={vi.inline.copy} icon={Copy} onClick={() => copyText(p.email!)} />
          </>}
        />
        <InfoRow
          label={vi.inline.facebook}
          value={p.facebook_name}
          actions={p.facebook_url && <QuickAction label={vi.inline.openFacebook} icon={ExternalLink} href={p.facebook_url} external />}
        />
        <InfoRow
          label={vi.form.facebookUrl}
          value={p.facebook_url && <span className="block truncate" title={p.facebook_url}>{shortUrl(p.facebook_url)}</span>}
          actions={p.facebook_url && <QuickAction label={vi.inline.openFacebook} icon={ExternalLink} href={p.facebook_url} external />}
        />
      </dl>
    </SectionCard>
  )
}
