"use client";

import { useState } from "react";
import Image from "next/image";
import { BedDouble, Clock, Factory, HeartHandshake, MapPin, Package, Sprout, UtensilsCrossed, Wallet, Briefcase, type LucideIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { dateLabel } from "@/lib/dol-times/format";
import type { Locale } from "@/lib/i18n/config";
import type { Eb3Industry, Eb3JobStatus, Eb3JobView } from "@/lib/services/eb3-jobs";
import { US_STATE_NAMES } from "@/lib/services/eb3-state-names";
import { useJobPick } from "./JobPick";
import { BTN_LINE, BTN_TEAL, fill, type Eb3Copy } from "./ui";

type Copy = Eb3Copy["jobs"];

const ICON: Record<Eb3Industry, LucideIcon> = {
  food: Package, restaurant: UtensilsCrossed, hotel: BedDouble, manufacturing: Factory,
  warehouse: Package, farm: Sprout, care: HeartHandshake, other: Briefcase,
};

const BADGE: Record<Exclude<Eb3JobStatus, "listed">, string> = {
  open: "bg-primary text-white",
  soon: "bg-white text-charcoal",
  closed: "bg-charcoal text-white",
};

function Fees({ job, copy }: { job: Eb3JobView; copy: Copy }) {
  if (!job.fee) return <p className="rounded-xl bg-eb3-pale p-4 text-[15px]">{copy.fee_ask}</p>;
  return (
    <dl className="grid grid-cols-2 gap-4 rounded-xl bg-eb3-pale p-4">
      <div>
        <dt className="text-sm">{copy.fee_label}</dt>
        <dd>
          <span className="block text-2xl font-bold tracking-[-0.02em] text-eb3-deep">{job.fee}</span>
          <span className="text-sm">{copy.fee_covers[job.feeCovers]}</span>
        </dd>
      </div>
      {job.dependentFee && (
        <div>
          <dt className="text-sm">{copy.dependent_label}</dt>
          <dd className="text-lg font-bold leading-8 text-eb3-deep">
            {job.dependentFee === "none" ? copy.dependent_none : fill(copy.dependent_fee, { fee: job.dependentFee })}
          </dd>
        </div>
      )}
    </dl>
  );
}

function JobCard({ job, copy, onOpen, onAsk }: { job: Eb3JobView; copy: Copy; onOpen: () => void; onAsk: () => void }) {
  const closed = job.status === "closed";
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-[#d5e3e0] bg-white">
      <div className="relative aspect-[16/9] bg-eb3-mid">
        {job.photo && (
          <Image
            src={job.photo}
            alt=""
            fill
            sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw"
            className={`object-cover ${closed ? "opacity-55 grayscale" : ""}`}
          />
        )}
        <p className="absolute bottom-3 left-3 rounded-full bg-eb3-sun px-3 py-1 text-sm font-semibold text-charcoal">{copy.industries[job.industry]}</p>
        {job.status !== "listed" && (
          <p className={`absolute left-3 top-3 rounded-full px-3 py-1 text-sm font-semibold ${BADGE[job.status]}`}>{copy.status[job.status]}</p>
        )}
        {job.photo && job.stockPhoto && (
          <p className="absolute bottom-3 right-3 rounded bg-black/65 px-2 py-0.5 text-[13px] text-white">{copy.stock}</p>
        )}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-[22px] font-bold leading-tight tracking-[-0.02em]">{job.employer}</h3>
            <p className="mt-0.5 font-medium">{job.title}</p>
          </div>
          {job.logo && <Image src={job.logo} alt="" width={96} height={48} className="h-11 w-auto max-w-24 object-contain" />}
        </div>
        <ul className="mb-4 mt-3 grid gap-1.5 text-[15px]">
          <li className="flex gap-2"><MapPin aria-hidden="true" className="mt-0.5 size-[18px] shrink-0 text-primary" />{job.place}</li>
          {job.wage && (
            <li className="flex gap-2">
              <Clock aria-hidden="true" className="mt-0.5 size-[18px] shrink-0 text-primary" />
              <span>{copy.wage_label}: <strong>{fill(copy.wage, { wage: job.wage })}</strong></span>
            </li>
          )}
        </ul>
        <Fees job={job} copy={copy} />
        {job.points.length > 0 && (
          <ul className="mt-4 grid list-disc gap-1 pl-5 text-[15px] marker:text-primary">
            {job.points.slice(0, 2).map((p) => <li key={p}>{p}</li>)}
          </ul>
        )}
        <div className="mt-auto grid grid-cols-[auto_minmax(0,1fr)] gap-2 pt-5">
          <button type="button" onClick={onOpen} aria-label={`${copy.detail}: ${job.employer}`} className={`${BTN_LINE} px-4! text-[15px]!`}>{copy.detail}</button>
          <button type="button" onClick={onAsk} aria-label={`${copy.action[job.status]}: ${job.employer}`} className={`${BTN_TEAL} px-3! text-[15px]!`}>{copy.action[job.status]}</button>
        </div>
      </div>
    </li>
  );
}

function JobDetail({ job, copy, locale, onAsk }: { job: Eb3JobView; copy: Copy; locale: Locale; onAsk: () => void }) {
  const rows = [
    [copy.industry_label, copy.industries[job.industry]],
    [copy.place_label, job.place],
    [copy.wage_label, job.wage && fill(copy.wage, { wage: job.wage })],
    [copy.english_label, job.english !== "unknown" && copy.english[job.english]],
    [copy.housing_label, job.housing !== "unknown" && copy.housing[job.housing]],
    [copy.openings_label, job.openings && job.status !== "closed" && fill(copy.openings, { n: job.openings })],
  ].filter((r): r is [string, string] => Boolean(r[1]));
  return (
    <DialogContent className="max-h-[88dvh] w-[calc(100%-32px)] max-w-xl overflow-y-auto rounded-2xl bg-white p-5 text-charcoal sm:p-7">
      <div className="pr-8">
        <DialogTitle className="text-2xl font-bold leading-tight tracking-[-0.02em]">{job.employer}</DialogTitle>
        <DialogDescription className="mt-1 text-base text-charcoal">{job.title}</DialogDescription>
      </div>
      <dl className="grid gap-2">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[130px_minmax(0,1fr)] gap-3">
            <dt className="text-[#4b5a58]">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <Fees job={job} copy={copy} />
      {job.points.length > 0 && (
        <ul className="grid list-disc gap-1 pl-5 marker:text-primary">{job.points.map((p) => <li key={p}>{p}</li>)}</ul>
      )}
      <p className="text-[15px]">{copy.detail_note}</p>
      <p className="text-sm text-[#4b5a58]">{fill(copy.updated, { date: dateLabel(job.updated, locale) })}</p>
      <button type="button" onClick={onAsk} className={BTN_TEAL}>{copy.action[job.status]}</button>
    </DialogContent>
  );
}

export default function JobList({ copy, locale }: { copy: Copy; locale: Locale }) {
  const { jobs, ask } = useJobPick();
  const [industry, setIndustry] = useState<Eb3Industry | "all">("all");
  const [state, setState] = useState("");
  const [detail, setDetail] = useState<Eb3JobView | null>(null);

  const industries = [...new Set(jobs.map((j) => j.industry))];
  const states = [...new Set(jobs.flatMap((j) => j.states))].sort();
  const shown = jobs.filter((j) => (industry === "all" || j.industry === industry) && (!state || j.states.includes(state)));

  const chip = (key: Eb3Industry | "all", label: string) => {
    const Icon = key === "all" ? null : ICON[key];
    return (
      <button
        key={key}
        type="button"
        aria-pressed={industry === key}
        onClick={() => setIndustry(key)}
        className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4.5 text-[15px] font-medium transition-[background-color,scale] duration-150 active:scale-[0.97] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary ${
          industry === key ? "bg-eb3-deep text-white" : "bg-eb3-pale hover:bg-[#d3e8e4]"
        }`}
      >
        {Icon && <Icon aria-hidden="true" className="size-[18px]" />}
        {label}
      </button>
    );
  };

  const askAbout = (job: Eb3JobView) => {
    setDetail(null);
    // after the dialog has given focus back
    setTimeout(() => ask(job), 0);
  };

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {chip("all", copy.all)}
        {industries.map((i) => chip(i, copy.industries[i]))}
        {states.length > 1 && (
          <select
            aria-label={copy.state_label}
            value={state}
            onChange={(e) => setState(e.target.value)}
            className="min-h-11 w-full rounded-full border border-[#8fa3a0] bg-white px-4 text-base focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary sm:ml-auto sm:w-56 sm:text-[15px]"
          >
            <option value="">{copy.all_states}</option>
            {states.map((s) => <option key={s} value={s}>{US_STATE_NAMES[s] ?? s}</option>)}
          </select>
        )}
      </div>
      <p aria-live="polite" className="sr-only">{fill(copy.count, { n: shown.length })}</p>
      {shown.length > 0 ? (
        <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((job) => (
            <JobCard key={job.id} job={job} copy={copy} onOpen={() => setDetail(job)} onAsk={() => ask(job)} />
          ))}
        </ul>
      ) : (
        <div className="mt-6 rounded-2xl bg-eb3-pale p-6">
          <p>{copy.no_match}</p>
          <button type="button" onClick={() => { setIndustry("all"); setState(""); }} className={`${BTN_LINE} mt-4`}>{copy.reset}</button>
        </div>
      )}
      <Dialog open={detail !== null} onOpenChange={(open) => !open && setDetail(null)}>
        {detail && <JobDetail job={detail} copy={copy} locale={locale} onAsk={() => askAbout(detail)} />}
      </Dialog>
    </>
  );
}
