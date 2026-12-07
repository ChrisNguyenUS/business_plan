// apps/website/src/components/portal/profile/ContactCard.tsx
'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import type { ProfileCopy } from '@/lib/portal/profile-copy';
import type { MessagesCopy } from '@/lib/portal/messages-copy';
import { sendJobMessage, sendMessage } from '@/lib/portal/messages';
import { REQUEST_MAX, checkPhone, fullName, savePhone, type PortalProfile, type RequestTarget } from '@/lib/portal/profile';

const BUTTON = 'w-full rounded-lg px-4 py-2 text-sm font-semibold sm:w-auto disabled:opacity-50';

function RequestChange({ kind, target, locale, text, sendErrors }: {
  kind: 'name' | 'email'; target: RequestTarget | null; locale: 'vi' | 'en'; text: ProfileCopy; sendErrors: MessagesCopy['errors'];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<RequestTarget | null>(null);
  const sending = useRef(false);
  const inputId = `profile-request-${kind}`;

  if (!target) return <p className="mt-1 text-xs text-muted-foreground">{text.contactManna}</p>;
  if (sentTo) {
    return (
      <p role="status" className="mt-2 text-sm text-emerald-700">
        {text.requestSent}{' '}
        <Link href={sentTo.kind === 'job' ? `/${locale}/portal/services/${sentTo.id}` : `/${locale}/portal/messages`} className="font-semibold text-primary underline">{text.openMessages}</Link>
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-1 text-sm font-semibold text-primary">
        {text.requestChange}
      </button>
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || !target) return;
    const value = draft.trim();
    if (value === '') return setError(text.requestEmpty);
    if ([...value].length > REQUEST_MAX) return setError(text.requestTooLong);
    sending.current = true;
    setBusy(true);
    setError(null);
    const body = text.requestBody(kind, value);
    const res = target.kind === 'job' ? await sendJobMessage(target.id, body) : await sendMessage(target.id, body);
    sending.current = false;
    setBusy(false);
    if (!res.ok) return setError(sendErrors[res.reason]);
    setSentTo(target);
  }

  return (
    <form onSubmit={submit} className="mt-2 space-y-2">
      <label htmlFor={inputId} className="block text-xs font-medium text-muted-foreground">{text.requestLabel}</label>
      <input
        id={inputId}
        value={draft}
        onChange={(e) => { setDraft(e.target.value); setError(null); }}
        className="w-full rounded-lg border border-border px-3 py-2 text-sm text-charcoal"
      />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={busy} className={`${BUTTON} bg-primary text-white`}>{busy ? text.requestSending : text.requestSend}</button>
        <button type="button" onClick={() => { setOpen(false); setError(null); }} className={`${BUTTON} border border-border text-charcoal`}>{text.cancel}</button>
      </div>
    </form>
  );
}

export function ContactCard({ profile, target, locale, text, sendErrors, onSaved }: {
  profile: PortalProfile; target: RequestTarget | null; locale: 'vi' | 'en'; text: ProfileCopy; sendErrors: MessagesCopy['errors']; onSaved: () => void;
}) {
  const [phone, setPhone] = useState(profile.phone);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const saving = useRef(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const checked = checkPhone(draft);
    if (!checked.ok) return setError(text.phoneInvalid);
    saving.current = true;
    setBusy(true);
    setError(null);
    const res = await savePhone(checked.value);
    saving.current = false;
    setBusy(false);
    if (!res.ok) return setError(res.reason === 'invalid' ? text.phoneInvalid : text.phoneFailed);
    setPhone(res.phone);
    setEditing(false);
    setSaved(true);
    onSaved();
  }

  return (
    <section className="rounded-2xl border border-border bg-white p-5">
      <h2 className="text-lg font-semibold text-charcoal">{text.contactTitle}</h2>
      <dl className="mt-4 space-y-4">
        <div>
          <dt className="text-xs font-medium text-muted-foreground">{text.nameLabel}</dt>
          <dd className="text-sm text-charcoal">{fullName(profile) || text.none}</dd>
          <RequestChange kind="name" target={target} locale={locale} text={text} sendErrors={sendErrors} />
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">{text.emailLabel}</dt>
          <dd className="break-all text-sm text-charcoal">{profile.email || text.none}</dd>
          <RequestChange kind="email" target={target} locale={locale} text={text} sendErrors={sendErrors} />
        </div>
        <div>
          {editing ? (
            <form onSubmit={save} className="space-y-2">
              <label htmlFor="profile-phone" className="block text-xs font-medium text-muted-foreground">{text.phoneLabel}</label>
              <input
                id="profile-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={30}
                value={draft}
                onChange={(e) => { setDraft(e.target.value); setError(null); }}
                className="w-full rounded-lg border border-border px-3 py-2 text-sm text-charcoal"
              />
              {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
              <div className="flex flex-col gap-2 sm:flex-row">
                <button type="submit" disabled={busy} className={`${BUTTON} bg-primary text-white`}>{busy ? text.saving : text.save}</button>
                <button type="button" onClick={() => { setEditing(false); setError(null); }} className={`${BUTTON} border border-border text-charcoal`}>{text.cancel}</button>
              </div>
            </form>
          ) : (
            <>
              <dt className="text-xs font-medium text-muted-foreground">{text.phoneLabel}</dt>
              <dd className="text-sm text-charcoal">
                {phone || text.none}
                {saved && <span role="status" className="ml-2 text-xs font-semibold text-emerald-700">{text.saved}</span>}
              </dd>
              <button
                type="button"
                onClick={() => { setDraft(phone ?? ''); setSaved(false); setEditing(true); }}
                className="mt-1 text-sm font-semibold text-primary"
              >
                {text.edit}
              </button>
            </>
          )}
        </div>
      </dl>
    </section>
  );
}
