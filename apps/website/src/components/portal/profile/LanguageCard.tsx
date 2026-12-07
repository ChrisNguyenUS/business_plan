// apps/website/src/components/portal/profile/LanguageCard.tsx
'use client';

import { useRef, useState } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import type { ProfileCopy } from '@/lib/portal/profile-copy';
import { saveLanguage, swapLocale, type PortalLanguage } from '@/lib/portal/profile';

const LANGS: PortalLanguage[] = ['vi', 'en'];

export function LanguageCard({ current, text, onSaved }: { current: PortalLanguage | null; text: ProfileCopy; onSaved: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale } = useParams<{ locale: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);

  async function choose(lang: PortalLanguage) {
    if (saving.current) return;
    if (lang === current) {
      // Already saved: only the URL may be out of step.
      if (lang !== locale) router.push(swapLocale(pathname, lang));
      return;
    }
    saving.current = true;
    setBusy(true);
    setError(null);
    const ok = await saveLanguage(lang);
    if (!ok) {
      saving.current = false;
      setBusy(false);
      return setError(text.languageFailed);
    }
    // On success stay busy: navigation is under way and a second tap must not save again.
    onSaved();
    router.push(swapLocale(pathname, lang));
  }

  return (
    <section className="rounded-2xl border border-border bg-white p-5">
      <h2 className="text-lg font-semibold text-charcoal">{text.languageTitle}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{text.languageHelp}</p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {LANGS.map((lang) => (
          <button
            key={lang}
            type="button"
            aria-pressed={current === lang}
            disabled={busy}
            onClick={() => choose(lang)}
            className={`w-full rounded-lg border px-4 py-2 text-sm font-semibold sm:w-auto disabled:opacity-50 ${current === lang ? 'border-primary bg-primary text-white' : 'border-border text-charcoal'}`}
          >
            {text.languageNames[lang]}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
