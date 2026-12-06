'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import { fullName, MAX_REQUEST_LENGTH, type FamilyPerson } from '@/lib/portal/family';
import { requestFamilyChange } from '@/lib/portal/family-request';
import { supabase } from '@/lib/supabase';

type Send = (args: { caseId: string; dependentId: string | null; message: string }) => Promise<string | null>;
const defaultSend: Send = (args) => requestFamilyChange(supabase, args);

export function CorrectionDialog({
  caseId,
  person,
  locale,
  onClose,
  onSent,
  send = defaultSend,
}: {
  caseId: string;
  person: FamilyPerson;
  locale: PortalLocale;
  onClose: () => void;
  onSent: () => void;
  send?: Send;
}) {
  const t = PORTAL_COPY[locale].family.dialog;
  const ids = useId();
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const name = fullName(person);

  useEffect(() => {
    boxRef.current?.focus();
  }, []);

  function close() {
    if (busy) return;
    onClose();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const text = message.trim();
    if (text === '') return setError(t.empty);
    if (text.length > MAX_REQUEST_LENGTH) return setError(t.tooLong);
    setBusy(true);
    setError(null);
    try {
      const id = await send({ caseId, dependentId: person.id, message: text });
      if (id) {
        setDone(true);
        onSent();
      } else {
        setError(t.error);
      }
    } catch {
      setError(t.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 sm:items-center" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${ids}-title`}
        className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 sm:max-w-lg sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && close()}
      >
        <h2 id={`${ids}-title`} className="text-base font-semibold text-charcoal">{t.title(name)}</h2>
        {done ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-emerald-700">{t.sent}</p>
            <div className="flex justify-end">
              <button type="button" onClick={onClose} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">{t.close}</button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-4 space-y-3">
            <label htmlFor={`${ids}-msg`} className="block text-sm font-medium text-charcoal">{t.label}</label>
            <textarea
              id={`${ids}-msg`}
              ref={boxRef}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t.placeholder}
              rows={4}
              className="w-full rounded-lg border border-border px-3 py-2 text-sm text-charcoal outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20"
            />
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className="rounded-lg px-4 py-2 text-sm font-medium text-charcoal hover:bg-muted">{t.cancel}</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                {busy ? t.sending : t.send}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
