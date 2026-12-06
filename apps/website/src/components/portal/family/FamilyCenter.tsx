'use client';

import { useState } from 'react';
import { PORTAL_COPY, type PortalLocale } from '@/lib/portal/copy';
import {
  ageOn, fullName, missingFields, todayInTexas, type FamilyPerson, type FamilyRequest, type PortalCaseFamily,
} from '@/lib/portal/family';
import { formatDay } from '@/lib/portal/model';
import { CorrectionDialog } from './CorrectionDialog';
import { FamilyBadges } from './FamilyBadges';

const personKey = (p: FamilyPerson) => p.id ?? 'principal';

export function FamilyCenter({
  family,
  locale,
  onChanged,
  today = todayInTexas(),
}: {
  family: PortalCaseFamily;
  locale: PortalLocale;
  onChanged: () => void;
  today?: string;
}) {
  const text = PORTAL_COPY[locale].family;
  const [selectedKey, setSelectedKey] = useState<string>(family.people[0] ? personKey(family.people[0]) : 'principal');
  const [dialogOpen, setDialogOpen] = useState(false);
  const cancelled = family.stage === 'cancelled';
  const selected = family.people.find((p) => personKey(p) === selectedKey) ?? family.people[0] ?? null;
  const ageText = (p: FamilyPerson) => {
    const age = ageOn(p.date_of_birth, today);
    return age === null ? text.noAge : text.age(age);
  };
  const value = (v: string | null) => (v && v.trim() !== '' ? v : text.notProvided);
  const requestsFor = (p: FamilyPerson) => family.requests.filter((r) => (p.relation === 'principal' ? r.for_principal : r.dependent_id === p.id));
  const renderRequest = (r: FamilyRequest, withLabel: boolean) => (
    <li key={r.id} className="rounded-xl border border-border p-3 text-sm">
      {withLabel && <p className="font-medium text-charcoal">{r.person_label}</p>}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{text.sentOn(formatDay(r.created_at, locale) ?? text.noAge)}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.status === 'open' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
          {text.requestStatus[r.status]}
        </span>
      </div>
      <p className="mt-1 whitespace-pre-wrap text-charcoal">{r.message}</p>
      {r.staff_reply && <p className="mt-2 text-muted-foreground">{text.reply}: {r.staff_reply}</p>}
    </li>
  );
  const knownIds = new Set(family.people.map((p) => p.id));
  const orphanRequests = family.requests.filter((r) => !r.for_principal && (r.dependent_id === null || !knownIds.has(r.dependent_id)));
  const dependents = family.people.filter((p) => p.relation !== 'principal');

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-charcoal">{text.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{text.intro}</p>
      </header>

      {cancelled && <p className="rounded-xl border border-border bg-muted/40 p-3 text-sm text-muted-foreground">{text.cancelledNote}</p>}

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-6">
        <div className="space-y-3">
          <ul aria-label={text.title} className="divide-y divide-border rounded-2xl border border-border bg-white">
            {family.people.map((p) => {
              const active = selected !== null && personKey(p) === personKey(selected);
              return (
                <li key={personKey(p)}>
                  <button
                    type="button"
                    onClick={() => setSelectedKey(personKey(p))}
                    aria-pressed={active}
                    className={`flex w-full flex-col gap-1 px-4 py-3 text-left ${active ? 'bg-teal-light/50' : 'hover:bg-muted/40'}`}
                  >
                    <span className="text-xs text-muted-foreground">{text.relation[p.relation]}</span>
                    <span className="font-medium text-charcoal">{fullName(p)}</span>
                    <span className="text-sm text-muted-foreground">{ageText(p)} · {text.status[p.applicant_status]}</span>
                    <FamilyBadges person={p} today={today} text={text} />
                  </button>
                </li>
              );
            })}
          </ul>
          {dependents.length === 0 && <p className="text-sm text-muted-foreground">{text.noDependents}</p>}
        </div>

        {selected && (
          <section aria-label={fullName(selected)} className="mt-6 space-y-5 rounded-2xl border border-border bg-white p-5 lg:mt-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs text-muted-foreground">{text.relation[selected.relation]}</p>
                <h2 className="text-lg font-semibold text-charcoal">{fullName(selected)}</h2>
              </div>
              {!cancelled && (
                <button type="button" onClick={() => setDialogOpen(true)} className="rounded-lg border border-primary px-3 py-1.5 text-sm font-semibold text-primary hover:bg-teal-light/40">
                  {text.requestButton}
                </button>
              )}
            </div>

            {(() => {
              const missing = missingFields(selected, today);
              return missing.length > 0 ? (
                <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{text.stillNeeds(missing.map((m) => text.missing[m]).join(', '))}</p>
              ) : null;
            })()}

            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {[
                [text.fields.firstName, value(selected.first_name)],
                [text.fields.middleName, value(selected.middle_name)],
                [text.fields.lastName, value(selected.last_name)],
                [text.fields.dateOfBirth, formatDay(selected.date_of_birth, locale) ?? text.notProvided],
                [text.fields.age, ageText(selected)],
                [text.fields.countryOfBirth, value(selected.country_of_birth)],
                [text.fields.citizenship, value(selected.citizenship_country)],
                [text.fields.passport, selected.passport_last4 ? text.passportMasked(selected.passport_last4) : text.notProvided],
                [text.fields.passportExpiry, formatDay(selected.passport_expires_on, locale) ?? text.notProvided],
                [text.fields.category, text.status[selected.applicant_status]],
              ].map(([label, v]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 text-charcoal">{v}</dd>
                </div>
              ))}
            </dl>

            {selected.client_note && (
              <div>
                <p className="text-xs text-muted-foreground">{text.fields.note}</p>
                <p className="mt-0.5 whitespace-pre-wrap text-sm text-charcoal">{selected.client_note}</p>
              </div>
            )}
            {selected.client_updated_at && (
              <p className="text-xs text-muted-foreground">{text.lastUpdated(formatDay(selected.client_updated_at, locale) ?? text.noAge)}</p>
            )}

            <div>
              <h3 className="text-sm font-semibold text-charcoal">{text.requestsTitle}</h3>
              {requestsFor(selected).length === 0 ? (
                <p className="mt-1 text-sm text-muted-foreground">{text.noRequests}</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {requestsFor(selected).map((r) => renderRequest(r, false))}
                </ul>
              )}
            </div>
          </section>
        )}
      </div>

      {orphanRequests.length > 0 && (
        <section aria-label={text.removedRequestsTitle} className="space-y-2">
          <h3 className="text-sm font-semibold text-charcoal">{text.removedRequestsTitle}</h3>
          <ul className="space-y-2">{orphanRequests.map((r) => renderRequest(r, true))}</ul>
        </section>
      )}

      <p className="text-xs text-muted-foreground">{text.footnote}</p>

      {dialogOpen && selected && (
        <CorrectionDialog caseId={family.eb3_case_id} person={selected} locale={locale} onClose={() => setDialogOpen(false)} onSent={onChanged} />
      )}
    </div>
  );
}
