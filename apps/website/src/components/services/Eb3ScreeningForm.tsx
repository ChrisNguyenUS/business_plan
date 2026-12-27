"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "@/components/layout/SiteLink";
import { CheckCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { generateEventId, trackFbq, trackGa } from "@/lib/analytics/events";
import type { Dictionary } from "@/lib/i18n/get-dictionary";
import type { Locale } from "@/lib/i18n/config";
import {
  buildEb3Payload,
  EB3_AGES_MAX,
  EB3_COMPANIONS_MAX,
  EB3_STEPS,
  eb3StepErrors,
  emptyEb3Answers,
  type Eb3Answers,
  type Eb3Errors,
  type Eb3Field,
  type Eb3UsStatus,
} from "@/lib/services/eb3-screening";
import Eb3MessengerButton from "./Eb3MessengerButton";
import { useJobPick } from "./eb3/JobPick";
import { BTN_LINE, BTN_TEAL, fill } from "./eb3/ui";

type FormCopy = Dictionary["eb3"]["form"];

const SELECT_CLASS =
  "flex h-12 w-full rounded-[10px] border border-[#8fa3a0] bg-white px-3.5 text-base transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const LABEL_CLASS = "block text-[15px] font-semibold text-charcoal mb-1.5";
const INPUT_CLASS = "h-12 rounded-[10px] border-[#8fa3a0] bg-white px-3.5 text-base md:text-base shadow-none";

// Element to focus when a field has the first error.
const FIELD_ELEMENT_ID: Partial<Record<Eb3Field, string>> = {
  full_name: "eb3-name",
  phone: "eb3-phone",
  contact: "eb3-contact",
  location: "eb3-location-vn",
  children_ages: "eb3-ages",
  consent: "eb3-consent",
};
const US_STATUSES: Eb3UsStatus[] = ["b1b2", "f1", "other_valid", "expired", "unknown"];

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
  return m ? decodeURIComponent(m[1]) : null;
}

export default function Eb3ScreeningForm({ copy, locale }: { copy: FormCopy; locale: Locale }) {
  const { jobs, jobId, setJobId, companions, setCompanions } = useJobPick();
  const [step, setStep] = useState(1);
  const [own, setOwn] = useState<Eb3Answers>(emptyEb3Answers);
  const [errors, setErrors] = useState<Eb3Errors>({});
  const [honeypot, setHoneypot] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const headingRef = useRef<HTMLParagraphElement>(null);
  const moved = useRef(false);

  const openJobs = jobs.filter((j) => j.status !== "closed");
  const job = openJobs.find((j) => j.id === jobId);
  const jobLabel = (j: (typeof jobs)[number]) => `${j.employer}, ${j.title}, ${j.place}`;
  // The job and the family size can also be set higher up the page.
  const answers: Eb3Answers = { ...own, job: job ? jobLabel(job) : "", companions };

  // A new step starts at its heading, for the eye and for screen readers.
  useEffect(() => {
    if (moved.current) headingRef.current?.focus();
  }, [step]);

  const go = (to: number) => {
    moved.current = true;
    setErrors({});
    setStep(to);
  };

  const set = <K extends Eb3Field>(field: K, value: Eb3Answers[K]) => {
    setOwn((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const errorProps = (field: Eb3Field) =>
    errors[field] ? { "aria-invalid": true, "aria-describedby": `eb3-error-${field}` } : {};
  const fieldError = (field: Eb3Field) => {
    const code = errors[field];
    if (!code) return null;
    const text = code === "required"
      ? copy.error_required
      : field === "phone" ? copy.error_phone : field === "contact" ? copy.error_contact : copy.error_invalid;
    return <p id={`eb3-error-${field}`} role="alert" className="mt-1.5 text-sm text-red-700">{text}</p>;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(false);
    const found = eb3StepErrors(answers, step);
    const first = (Object.keys(found) as Eb3Field[])[0];
    if (first) {
      setErrors(found);
      document.getElementById(FIELD_ELEMENT_ID[first] ?? "")?.focus();
      return;
    }
    if (step < EB3_STEPS) return go(step + 1);

    setLoading(true);
    try {
      const params = new URLSearchParams(window.location.search);
      const eventId = generateEventId();
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...buildEb3Payload(answers),
          locale,
          utm_source: params.get("utm_source") || "",
          utm_medium: params.get("utm_medium") || "",
          utm_campaign: params.get("utm_campaign") || "",
          utm_content: params.get("utm_content") || "",
          utm_term: params.get("utm_term") || "",
          fbclid: params.get("fbclid") || "",
          gclid: params.get("gclid") || "",
          event_id: eventId,
          event_source_url: window.location.href,
          fbp: readCookie("_fbp"),
          fbc: readCookie("_fbc"),
          website: honeypot,
        }),
      });

      if (!res.ok) {
        setSubmitError(true);
        return;
      }
      trackFbq("Lead", { content_name: "eb3" }, eventId);
      trackGa("generate_lead", { service: "eb3", locale });
      setSubmitted(true);
    } catch {
      setSubmitError(true);
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <div role="status" className="py-12 text-center">
        <CheckCircle aria-hidden="true" className="mx-auto mb-4 h-16 w-16 text-primary" />
        <p className="mb-1 text-lg font-semibold text-charcoal">{copy.success_title}</p>
        <p className="mb-6">{copy.success_desc}</p>
        <Eb3MessengerButton label={copy.success_cta} />
      </div>
    );
  }

  const inUs = answers.location === "us";
  const usStatus = answers.us_status && copy[`us_status_${answers.us_status}`];
  const review: { label: string; value: ReactNode; step: number }[] = [
    { label: copy.full_name, value: answers.full_name, step: 1 },
    { label: copy.phone, value: answers.phone, step: 1 },
    { label: copy.contact, value: answers.contact, step: 1 },
    { label: copy.job, value: answers.job, step: 2 },
    { label: copy.location, value: answers.location && copy[`location_${answers.location}`], step: 2 },
    { label: copy.us_status, value: inUs && usStatus, step: 2 },
    { label: copy.companions, value: answers.companions === "" ? "" : String(answers.companions), step: 2 },
    { label: copy.children_ages, value: answers.companions !== 0 && answers.children_ages, step: 2 },
  ].filter((r) => r.value);

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {/* Honeypot */}
      <input
        type="text"
        name="website"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        className="hidden"
        tabIndex={-1}
        autoComplete="off"
      />

      <div>
        <p ref={headingRef} tabIndex={-1} className="text-xl font-bold tracking-[-0.01em] outline-none">{copy.steps[step - 1]}</p>
        <p className="mt-0.5 text-[15px] text-[#4b5a58]">{fill(copy.progress, { n: step, total: EB3_STEPS })}</p>
        <div aria-hidden="true" className="mt-3 grid grid-cols-3 gap-1.5">
          {copy.steps.map((s, i) => (
            <span key={s} className={`h-1.5 rounded-full transition-colors duration-200 ${i < step ? "bg-primary" : "bg-[#d5e3e0]"}`} />
          ))}
        </div>
      </div>

      {step === 1 && (
        <>
          <div>
            <label className={LABEL_CLASS} htmlFor="eb3-name">{copy.full_name}</label>
            <Input id="eb3-name" autoComplete="name" value={answers.full_name} onChange={(e) => set("full_name", e.target.value)} className={INPUT_CLASS} {...errorProps("full_name")} />
            {fieldError("full_name")}
          </div>
          <div>
            <label className={LABEL_CLASS} htmlFor="eb3-phone">{copy.phone}</label>
            <Input id="eb3-phone" type="tel" inputMode="tel" autoComplete="tel" value={answers.phone} onChange={(e) => set("phone", e.target.value)} className={INPUT_CLASS} {...errorProps("phone")} />
            {fieldError("phone") ?? <p className="mt-1.5 text-sm text-[#4b5a58]">{copy.phone_hint}</p>}
          </div>
          <div>
            <label className={LABEL_CLASS} htmlFor="eb3-contact">{copy.contact} <span className="font-normal">({copy.optional})</span></label>
            <Input id="eb3-contact" value={answers.contact} onChange={(e) => set("contact", e.target.value)} className={INPUT_CLASS} {...errorProps("contact")} />
            {fieldError("contact")}
          </div>
        </>
      )}

      {step === 2 && (
        <>
          {openJobs.length > 0 && (
            <div>
              <label className={LABEL_CLASS} htmlFor="eb3-job">{copy.job}</label>
              <select id="eb3-job" value={jobId} onChange={(e) => setJobId(e.target.value)} className={SELECT_CLASS}>
                <option value="">{copy.job_none}</option>
                {openJobs.map((j) => <option key={j.id} value={j.id}>{jobLabel(j)}</option>)}
              </select>
            </div>
          )}
          <fieldset {...errorProps("location")}>
            <legend className={LABEL_CLASS}>{copy.location}</legend>
            <div className="grid grid-cols-2 gap-3">
              {(["vn", "us"] as const).map((loc) => (
                <button
                  key={loc}
                  id={`eb3-location-${loc}`}
                  type="button"
                  onClick={() => set("location", loc)}
                  aria-pressed={answers.location === loc}
                  className={`h-12 rounded-[10px] border text-base font-medium transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                    answers.location === loc ? "border-primary bg-primary text-white" : "border-[#8fa3a0] hover:border-primary"
                  }`}
                >
                  {copy[`location_${loc}`]}
                </button>
              ))}
            </div>
            {fieldError("location")}
          </fieldset>
          {inUs && (
            <div>
              <label className={LABEL_CLASS} htmlFor="eb3-status">{copy.us_status} <span className="font-normal">({copy.optional})</span></label>
              <select id="eb3-status" value={answers.us_status} onChange={(e) => set("us_status", e.target.value as Eb3Answers["us_status"])} className={SELECT_CLASS}>
                <option value="">{copy.select_placeholder}</option>
                {US_STATUSES.map((s) => <option key={s} value={s}>{copy[`us_status_${s}`]}</option>)}
              </select>
            </div>
          )}
          <div className="grid gap-5 sm:grid-cols-2 sm:items-end sm:gap-4">
            <div>
              <label className={LABEL_CLASS} htmlFor="eb3-companions">{copy.companions} <span className="font-normal">({copy.optional})</span></label>
              <select id="eb3-companions" value={companions} onChange={(e) => setCompanions(e.target.value === "" ? "" : Number(e.target.value))} className={SELECT_CLASS}>
                <option value="">{copy.select_placeholder}</option>
                {Array.from({ length: EB3_COMPANIONS_MAX + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            {answers.companions !== 0 && (
              <div>
                <label className={LABEL_CLASS} htmlFor="eb3-ages">{copy.children_ages} <span className="font-normal">({copy.optional})</span></label>
                <Input id="eb3-ages" maxLength={EB3_AGES_MAX} placeholder={copy.ages_example} value={answers.children_ages} onChange={(e) => set("children_ages", e.target.value)} className={INPUT_CLASS} {...errorProps("children_ages")} />
                {fieldError("children_ages")}
              </div>
            )}
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <dl className="grid gap-2.5 rounded-xl bg-eb3-pale p-4">
            {review.map((r) => (
              <div key={r.label} className="grid gap-x-4 sm:grid-cols-[180px_minmax(0,1fr)]">
                <dt className="text-[15px] text-[#4b5a58]">{r.label}</dt>
                <dd className="font-medium [overflow-wrap:anywhere]">{r.value}</dd>
              </div>
            ))}
          </dl>
          <div>
            <label className="flex items-start gap-3 text-[15px]">
              <input id="eb3-consent" type="checkbox" checked={answers.consent} onChange={(e) => set("consent", e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-primary" {...errorProps("consent")} />
              <span>
                {copy.consent_before}{" "}
                <Link href={`/${locale}/privacy-policy`} target="_blank" className="font-semibold text-primary underline underline-offset-4">{copy.consent_link}</Link>
                {copy.consent_after}
              </span>
            </label>
            {fieldError("consent")}
          </div>
        </>
      )}

      {submitError && <p role="alert" className="text-sm text-red-700">{copy.error_submit}</p>}

      <div className="flex gap-3">
        {step > 1 && <button type="button" disabled={loading} onClick={() => go(step - 1)} className={BTN_LINE}>{copy.back}</button>}
        <button type="submit" disabled={loading} className={`${BTN_TEAL} flex-1 disabled:opacity-60`}>
          {step < EB3_STEPS ? copy.next : loading ? copy.submitting : copy.submit}
        </button>
      </div>
    </form>
  );
}
