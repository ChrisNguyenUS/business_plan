// apps/website/src/components/portal/profile/SecurityCard.tsx
'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ProfileCopy } from '@/lib/portal/profile-copy';
import { sendPasswordReset } from '@/lib/portal/profile';

const BUTTON = 'w-full rounded-lg px-4 py-2 text-sm font-semibold sm:w-auto disabled:opacity-50';

export function SecurityCard({ email, methods, locale, text, onSignOut }: {
  email: string | null; methods: { password: boolean; google: boolean }; locale: 'vi' | 'en'; text: ProfileCopy; onSignOut: () => Promise<void> | void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const methodLabel = [methods.google && text.methodGoogle, methods.password && text.methodPassword].filter(Boolean).join(', ');

  async function reset() {
    if (sending.current || !email) return;
    sending.current = true;
    setBusy(true);
    setSent(false);
    setError(null);
    const res = await sendPasswordReset(email, locale);
    sending.current = false;
    setBusy(false);
    if (!res.ok) return setError(text.resetFailed);
    setSent(true);
  }

  async function signOut() {
    await onSignOut();
    router.push(`/${locale}/login`);
  }

  return (
    <section className="rounded-2xl border border-border bg-white p-5">
      <h2 className="text-lg font-semibold text-charcoal">{text.securityTitle}</h2>
      <dl className="mt-4 space-y-4">
        <div>
          <dt className="text-xs font-medium text-muted-foreground">{text.signInEmail}</dt>
          <dd className="break-all text-sm text-charcoal">{email}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-muted-foreground">{text.signInMethod}</dt>
          <dd className="text-sm text-charcoal">{methodLabel}</dd>
        </div>
      </dl>
      {methods.password && email ? (
        <div className="mt-4">
          <button type="button" onClick={reset} disabled={busy} className={`${BUTTON} border border-border text-charcoal`}>
            {busy ? text.sendingReset : text.sendReset}
          </button>
          {sent && <p role="status" className="mt-2 text-sm text-emerald-700">{text.resetSent}</p>}
          {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        </div>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">{text.googleNote}</p>
      )}
      <button type="button" onClick={signOut} className={`${BUTTON} mt-6 bg-charcoal text-white`}>{text.signOut}</button>
    </section>
  );
}
