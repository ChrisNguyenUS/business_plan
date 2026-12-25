"use client";

import { useRef } from "react";
import Image from "next/image";
import type { Eb3Industry, Eb3JobStatus, Eb3JobView } from "@/lib/services/eb3-jobs";
import { useJobPick } from "./JobPick";
import { BTN_PALE, H3, fill, scrollToId, type Eb3Copy } from "./ui";

const BADGE: Record<Eb3JobStatus, string> = {
  open: "bg-primary text-white",
  soon: "bg-eb3-sun text-charcoal",
  closed: "bg-charcoal text-white",
};

function JobCard({ job, copy, on, onAction }: { job: Eb3JobView; copy: Eb3Copy["jobs"]; on: boolean; onAction: () => void }) {
  const closed = job.status === "closed";
  const openings = closed ? copy.filled : job.openings && fill(copy.openings, { n: job.openings });
  const facts = [
    { label: copy.english_label, value: copy.english[job.english] },
    { label: copy.housing_label, value: copy.housing[job.housing] },
    ...(openings ? [{ label: copy.openings_label, value: openings }] : []),
  ];
  return (
    <li id={`eb3-job-${job.id}`} className="group flex w-[82vw] max-w-[340px] shrink-0 snap-center scroll-mt-28 flex-col sm:w-auto sm:max-w-none">
      <div className={`relative aspect-[4/3] overflow-hidden rounded-2xl ${job.photo ? "bg-white" : "bg-eb3-mid"} ${on ? "outline-4 outline-eb3-sun" : ""}`}>
        {job.photo ? (
          <Image
            src={job.photo}
            alt=""
            fill
            sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 340px"
            className={`object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04] ${closed ? "opacity-55 grayscale" : ""}`}
          />
        ) : (
          <p className="flex size-full items-center justify-center p-6 text-center text-2xl font-bold tracking-tight text-white">
            {copy.industries[job.industry]}
          </p>
        )}
        <p className={`absolute left-3 top-3 rounded-full px-3 py-1 text-sm font-semibold ${BADGE[job.status]}`}>{copy.status[job.status]}</p>
        {job.wage && (
          <p className="absolute bottom-3 left-3 rounded-[10px] bg-white px-3 py-1.5 text-[17px] font-bold text-charcoal">
            {fill(copy.wage, { wage: job.wage })}
          </p>
        )}
        {job.photo && job.stockPhoto && (
          <p className="absolute bottom-3 right-3 rounded bg-black/60 px-2 py-0.5 text-[13px] text-white">{copy.stock}</p>
        )}
      </div>
      <h3 className={`mt-4 ${H3}`}>{job.title}</h3>
      <p className="mt-1 font-medium">{job.employer}</p>
      <p className="text-[#4b5a58]">{job.place}</p>
      <dl className="mb-5 mt-3 grid gap-1 text-[15px]">
        {facts.map((f) => (
          <div key={f.label} className="flex gap-2">
            <dt className="w-24 shrink-0 text-[#4b5a58]">{f.label}</dt>
            <dd className="font-medium">{f.value}</dd>
          </div>
        ))}
      </dl>
      <button type="button" onClick={onAction} aria-label={`${copy.action[job.status]}: ${job.title}`} className={`mt-auto ${BTN_PALE}`}>
        {copy.action[job.status]}
      </button>
    </li>
  );
}

export default function JobList({ copy }: { copy: Eb3Copy["jobs"] }) {
  const { jobs, industry, setIndustry, highlight, ask } = useJobPick();
  const listRef = useRef<HTMLUListElement>(null);

  const counts = new Map<Eb3Industry, number>();
  for (const j of jobs) counts.set(j.industry, (counts.get(j.industry) ?? 0) + 1);
  const chips: { key: Eb3Industry | "all"; label: string }[] = [
    { key: "all", label: `${copy.all} (${jobs.length})` },
    ...[...counts].map(([key, n]) => ({ key, label: `${copy.industries[key]} (${n})` })),
  ];
  const shown = industry === "all" ? jobs : jobs.filter((j) => j.industry === industry);

  const filter = (key: Eb3Industry | "all") => {
    setIndustry(key);
    listRef.current?.scrollTo({ left: 0 });
  };

  // A closed job leads to live ones: the same industry when it has any, else all.
  const showSimilar = (job: Eb3JobView) => {
    const alive = jobs.some((j) => j.industry === job.industry && j.status !== "closed");
    filter(alive ? job.industry : "all");
    scrollToId("eb3-jobs");
  };

  return (
    <>
      {counts.size > 1 && (
        <div className="mt-7 flex flex-wrap gap-2">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={industry === c.key}
              onClick={() => filter(c.key)}
              className={`min-h-11 rounded-full px-4.5 text-[15px] font-medium transition-[background-color,scale] duration-150 active:scale-[0.97] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-eb3-sun ${
                industry === c.key ? "bg-eb3-deep text-white" : "bg-eb3-pale hover:bg-[#d3e8e4]"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      <ul
        ref={listRef}
        className="-mx-5 mt-7 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 py-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-x-6 sm:gap-y-10 sm:overflow-visible sm:px-0 lg:grid-cols-3"
      >
        {shown.map((job) => (
          <JobCard
            key={job.id}
            job={job}
            copy={copy}
            on={highlight === job.id}
            onAction={() => (job.status === "closed" ? showSimilar(job) : ask(job))}
          />
        ))}
      </ul>
    </>
  );
}
