"use client";

import { useState } from "react";
import Image from "next/image";
import { jobsByState } from "@/lib/services/eb3-jobs";
import type { UsState } from "@/lib/services/eb3-us-states";
import { useJobPick } from "./JobPick";
import { BTN_TEAL, fill, type Eb3Copy } from "./ui";

/** `states` holds only the states that have a job: the full map is a static SVG. */
export default function JobMap({ states, hero, jobsCopy }: { states: UsState[]; hero: Eb3Copy["hero"]; jobsCopy: Eb3Copy["jobs"] }) {
  const { jobs, reveal } = useJobPick();
  const groups = jobsByState(jobs).flatMap((g) => {
    const shape = states.find((s) => s.code === g.state);
    return shape ? [{ ...g, shape }] : [];
  });
  const [picked, setPicked] = useState(groups[0]?.state ?? "");
  const current = groups.find((g) => g.state === picked) ?? groups[0];
  if (!current) return null;

  const job = current.jobs[0];
  const pin = groups.length > 6 ? "size-9 -m-4.5 sm:size-12 sm:-m-6" : "size-11 -m-5.5 sm:size-[72px] sm:-m-9";
  const facts = [
    job.place,
    job.wage && fill(jobsCopy.wage, { wage: job.wage }),
    jobsCopy.status[job.status],
    current.jobs.length > 1 && fill(hero.map_more, { n: current.jobs.length - 1 }),
  ].filter(Boolean);

  return (
    <div>
      <div className="relative aspect-[975/610]">
        {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, nothing to optimise */}
        <img src="/images/eb3/us-map.svg" alt={hero.map_label} className="absolute inset-0 size-full" />
        <svg viewBox="0 0 975 610" aria-hidden="true" className="absolute inset-0 size-full">
          {groups.map((g) => (
            <path
              key={g.state}
              d={g.shape.d}
              strokeWidth="1.5"
              className={`stroke-eb3-deep transition-[fill] duration-200 ${g.state === current.state ? "fill-eb3-sun" : "fill-[#3c9b90]"}`}
            />
          ))}
        </svg>
        {groups.map((g, i) => {
          const on = g.state === current.state;
          const first = g.jobs[0];
          return (
            <button
              key={g.state}
              type="button"
              aria-pressed={on}
              aria-label={`${g.shape.name}: ${g.jobs.map((j) => j.title).join(", ")}`}
              onClick={() => setPicked(g.state)}
              onMouseEnter={() => setPicked(g.state)}
              onFocus={() => setPicked(g.state)}
              style={{ left: `${g.shape.x / 9.75}%`, top: `${g.shape.y / 6.1}%`, animationDelay: `${200 + i * 80}ms` }}
              className={`eb3-pop absolute ${pin} rounded-full border-4 bg-primary transition-[scale,border-color] duration-200 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-eb3-sun ${on ? "z-10 scale-[1.18] border-eb3-sun" : "border-white"}`}
            >
              {first.photo ? (
                <Image src={first.photo} alt="" width={96} height={96} className="size-full rounded-full object-cover" />
              ) : (
                <span className="text-sm font-bold text-white">{g.jobs.length}</span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-2xl bg-white px-5 py-4 text-charcoal">
        <div aria-live="polite">
          <p className="text-lg font-bold leading-snug">{job.title}</p>
          <p className="text-[15px]">{job.employer}</p>
          <p className="text-[15px]">{facts.join(", ")}</p>
        </div>
        <button type="button" onClick={() => reveal(job)} className={BTN_TEAL}>{hero.map_view}</button>
      </div>
    </div>
  );
}
