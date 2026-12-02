'use client';

// The checker's four fields as dark popovers that open above the bar
// (category with Employment/Family tabs, country list, filing method, calendar).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, ChevronUp, Flag, Globe } from 'lucide-react';
import type { Locale } from '@/lib/i18n/config';
import { CATEGORY_LABELS, type Category } from '@/lib/visa-bulletin/categories';
import type { BirthCountry, Filing } from '@/lib/visa-bulletin/check';
import { BIRTH_COUNTRIES } from '@/lib/visa-bulletin/checker';
import { CHECK_COPY } from '@/lib/visa-bulletin/copy';
import { daysInMonth } from '@/lib/visa-bulletin/format';

// Phones: a sheet pinned to the bottom of the screen over the form. md+: a panel above its field.
const PANEL = 'fixed inset-x-2 bottom-2 z-[70] max-h-[80dvh] overflow-y-auto rounded-3xl bg-[#2b2b2b] p-2 text-white shadow-[0_16px_48px_rgba(0,0,0,0.45)] origin-bottom transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] starting:translate-y-1 starting:scale-[0.98] starting:opacity-0 motion-reduce:transition-none md:absolute md:inset-x-auto md:bottom-[calc(100%+12px)] md:left-0 md:z-10 md:max-h-none md:overflow-visible';
const ROW = 'flex w-full items-center justify-between gap-6 rounded-2xl px-4 py-3 text-left transition-colors hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none';

/** One field of the bar: small label, big value, chevron; the panel opens above it. */
function Field({ label, value, open, onToggle, children, panelClass = '' }: {
  label: string; value: ReactNode; open: boolean; onToggle: () => void; children: ReactNode; panelClass?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onToggle(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onToggle(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true); };
  }, [open, onToggle]);
  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={`flex w-full items-end justify-between gap-3 rounded-2xl px-4 py-3 text-left transition-[background-color,transform] duration-150 ease-out active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-primary ${open ? 'bg-white/10' : 'hover:bg-white/5'}`}
      >
        <span className="min-w-0">
          <span className="block text-sm text-white/55">{label}</span>
          <span className="mt-1 block truncate text-lg font-medium text-white sm:text-xl">{value}</span>
        </span>
        <ChevronUp className={`mb-1.5 h-5 w-5 shrink-0 text-white/70 transition-transform ${open ? '' : 'rotate-180'}`} aria-hidden />
      </button>
      {open && <div className={`${PANEL} ${panelClass}`}>{children}</div>}
    </div>
  );
}

export type OpenField = 'category' | 'born' | 'filing' | 'date' | null;

interface Shared { locale: Locale; open: OpenField; setOpen: (f: OpenField) => void }

export function CategoryField({ locale, open, setOpen, value, onChange, family, employment }: Shared & {
  value: Category; onChange: (c: Category) => void; family: Category[]; employment: Category[];
}) {
  const t = CHECK_COPY[locale];
  const [tab, setTab] = useState<'employment' | 'family'>(value.startsWith('F') ? 'family' : 'employment');
  const list = tab === 'family' ? family : employment;
  const label = CATEGORY_LABELS[value];
  return (
    <Field label={t.category} value={`${label.code} · ${label[locale]}`} open={open === 'category'}
      onToggle={() => setOpen(open === 'category' ? null : 'category')} panelClass="md:w-[30rem]">
      <div className="mb-2 grid grid-cols-2 gap-1 rounded-2xl bg-white/10 p-1 text-sm font-medium">
        {(['employment', 'family'] as const).map((g) => (
          <button key={g} type="button" onClick={() => setTab(g)}
            className={`rounded-xl px-3 py-2 transition-colors ${tab === g ? 'bg-white/20 text-white' : 'text-white/55 hover:text-white'}`}>
            {g === 'family' ? t.family : t.employment}
          </button>
        ))}
      </div>
      <div role="listbox" aria-label={t.category} className="max-h-[22rem] overflow-y-auto">
        {list.map((k) => (
          <button key={k} type="button" role="option" aria-selected={k === value}
            onClick={() => { onChange(k); setOpen(null); }}
            className={`${ROW} ${k === value ? 'bg-white/15' : ''}`}>
            <span className="shrink-0 text-xl font-medium">{CATEGORY_LABELS[k].code}</span>
            <span className="text-right text-white/55">{CATEGORY_LABELS[k][locale]}</span>
          </button>
        ))}
      </div>
    </Field>
  );
}

export function CountryField({ locale, open, setOpen, value, onChange }: Shared & {
  value: BirthCountry; onChange: (c: BirthCountry) => void;
}) {
  const t = CHECK_COPY[locale];
  return (
    <Field label={t.born} value={t.countries[value]} open={open === 'born'}
      onToggle={() => setOpen(open === 'born' ? null : 'born')} panelClass="md:w-[28rem]">
      <div role="listbox" aria-label={t.born} className="grid max-h-[22rem] grid-cols-2 gap-0.5 overflow-y-auto">
        {BIRTH_COUNTRIES.map((k) => (
          <button key={k} type="button" role="option" aria-selected={k === value}
            onClick={() => { onChange(k); setOpen(null); }}
            className={`${ROW} text-lg ${k === value ? 'bg-white/15' : ''}`}>
            {t.countries[k]}
          </button>
        ))}
      </div>
    </Field>
  );
}

export function FilingField({ locale, open, setOpen, value, onChange }: Shared & {
  value: Filing; onChange: (f: Filing) => void;
}) {
  const t = CHECK_COPY[locale];
  const opts = [
    { v: 'in_us' as const, title: t.inUs, sub: t.inUsSub, Icon: Flag },
    { v: 'abroad' as const, title: t.abroad, sub: t.abroadSub, Icon: Globe },
  ];
  return (
    <Field label={t.where} value={value === 'in_us' ? t.inUs : t.abroad} open={open === 'filing'}
      onToggle={() => setOpen(open === 'filing' ? null : 'filing')} panelClass="md:w-[26rem]">
      <div role="listbox" aria-label={t.where}>
        {opts.map(({ v, title, sub, Icon }) => (
          <button key={v} type="button" role="option" aria-selected={v === value}
            onClick={() => { onChange(v); setOpen(null); }}
            className={`${ROW} justify-start gap-4 ${v === value ? 'bg-white/15' : ''}`}>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10">
              <Icon className="h-5 w-5 text-white/80" aria-hidden />
            </span>
            <span>
              <span className="block text-xl font-medium">{title}</span>
              <span className="block text-white/55">{sub}</span>
            </span>
          </button>
        ))}
      </div>
    </Field>
  );
}

const WEEK = { vi: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'], en: ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] };
const MONTH_NAMES = {
  vi: ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};
const pad = (n: number) => String(n).padStart(2, '0');

/** ISO -> "24/11/2026" (vi) | "11/24/2026" (en) */
function display(iso: string, locale: Locale): string {
  const [y, m, d] = iso.split('-');
  return locale === 'vi' ? `${d}/${m}/${y}` : `${m}/${d}/${y}`;
}

/** Typed date in the locale's order -> ISO, or null. */
function parseTyped(text: string, locale: Locale): string | null {
  const m = /^(\d{1,2})\D+(\d{1,2})\D+(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const [a, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const [d, mo] = locale === 'vi' ? [a, b] : [b, a];
  if (y < 1970 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

export function DateField({ locale, open, setOpen, value, onChange }: Shared & {
  value: string; onChange: (iso: string) => void;
}) {
  const t = CHECK_COPY[locale];
  const today = new Date();
  const [view, setView] = useState(() => (value ? { y: Number(value.slice(0, 4)), m: Number(value.slice(5, 7)) } : { y: today.getFullYear(), m: today.getMonth() + 1 }));
  const [typed, setTyped] = useState(value ? display(value, locale) : '');
  const placeholder = locale === 'vi' ? 'dd/mm/yyyy' : 'mm/dd/yyyy';

  const first = new Date(Date.UTC(view.y, view.m - 1, 1)).getUTCDay();
  const len = daysInMonth(view.y, view.m);
  const cells: Array<number | null> = [...Array(first).fill(null), ...Array.from({ length: len }, (_, i) => i + 1)];
  const step = (n: number) => setView(({ y, m }) => { const t2 = y * 12 + (m - 1) + n; return { y: Math.floor(t2 / 12), m: (t2 % 12) + 1 }; });
  const pick = (d: number) => { const iso = `${view.y}-${pad(view.m)}-${pad(d)}`; onChange(iso); setTyped(display(iso, locale)); setOpen(null); };
  const years = Array.from({ length: today.getFullYear() - 1970 + 1 }, (_, i) => today.getFullYear() - i);

  return (
    <Field label={t.pd} value={value ? display(value, locale) : <span className="text-white/40">{placeholder}</span>} open={open === 'date'}
      onToggle={() => setOpen(open === 'date' ? null : 'date')} panelClass="md:w-[22rem] md:left-auto md:right-0">
      <div className="p-2">
        <input
          value={typed}
          onChange={(e) => { setTyped(e.target.value); const iso = parseTyped(e.target.value, locale); if (iso) { onChange(iso); setView({ y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) }); } }}
          inputMode="numeric"
          placeholder={placeholder}
          aria-label={t.pd}
          className="w-full rounded-2xl bg-white/10 px-4 py-3 text-xl tracking-wide text-white outline-none placeholder:text-white/35 focus-visible:ring-2 focus-visible:ring-primary"
        />
        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex gap-1">
            <select value={view.m} onChange={(e) => setView((v) => ({ ...v, m: Number(e.target.value) }))} aria-label={locale === 'vi' ? 'Tháng' : 'Month'}
              className="rounded-lg bg-transparent px-1 py-1 text-lg font-semibold text-white outline-none hover:bg-white/10 [&>option]:text-charcoal">
              {MONTH_NAMES[locale].map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
            </select>
            <select value={view.y} onChange={(e) => setView((v) => ({ ...v, y: Number(e.target.value) }))} aria-label={locale === 'vi' ? 'Năm' : 'Year'}
              className="rounded-lg bg-transparent px-1 py-1 text-lg font-semibold text-white outline-none hover:bg-white/10 [&>option]:text-charcoal">
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div className="flex">
            <button type="button" onClick={() => step(-1)} className="rounded-full p-2 hover:bg-white/10" aria-label={locale === 'vi' ? 'Tháng trước' : 'Previous month'}><ChevronLeft className="h-5 w-5" /></button>
            <button type="button" onClick={() => step(1)} className="rounded-full p-2 hover:bg-white/10" aria-label={locale === 'vi' ? 'Tháng sau' : 'Next month'}><ChevronRight className="h-5 w-5" /></button>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-sm">
          {WEEK[locale].map((w) => <span key={w} className="py-1 text-white/45">{w}</span>)}
          {cells.map((d, i) => {
            if (d === null) return <span key={`b${i}`} />;
            const iso = `${view.y}-${pad(view.m)}-${pad(d)}`;
            const selected = iso === value;
            return (
              <button key={iso} type="button" onClick={() => pick(d)} aria-pressed={selected}
                className={`aspect-square rounded-xl text-base transition-colors ${selected ? 'bg-primary font-semibold text-white' : 'hover:bg-white/10'}`}>
                {d}
              </button>
            );
          })}
        </div>
      </div>
    </Field>
  );
}
