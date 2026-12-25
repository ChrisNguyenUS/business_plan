"use client";

import { useState } from "react";
import { H2, H3, LEAD, type Eb3Copy } from "./ui";

export interface ProcessLane {
  key: string;
  name: string;
  who: string;
  steps: { title: string; desc: string; time: string }[];
}

const LANE_COLOR: Record<string, string> = {
  prep: "bg-eb3-sun text-charcoal",
  dol: "bg-primary text-white",
  uscis: "bg-eb3-mid text-white",
  dos: "bg-eb3-deep text-white",
  nvc: "bg-primary text-white",
  final: "bg-eb3-sun text-charcoal",
};

type Place = "vn" | "us";

/** Lanes arrive with their times already filled in by the server. */
export default function Process({ copy, lanes }: { copy: Pick<Eb3Copy["process"], "title" | "sub" | "where" | "vn" | "us">; lanes: Record<Place, ProcessLane[]> }) {
  const [place, setPlace] = useState<Place>("vn");
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <h2 className={H2}>{copy.title}</h2>
        <div role="group" aria-label={copy.where} className="flex w-full rounded-full bg-eb3-pale p-1 sm:w-auto">
          {(["vn", "us"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={place === p}
              onClick={() => setPlace(p)}
              className={`min-h-11 flex-1 rounded-full px-5 text-[15px] font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-eb3-sun sm:flex-none ${place === p ? "bg-eb3-deep text-white" : ""}`}
            >
              {copy[p]}
            </button>
          ))}
        </div>
      </div>
      <p className={LEAD}>{copy.sub}</p>
      <ol className="mt-10 grid gap-3">
        {lanes[place].map((lane) => (
          <li key={lane.key} className="eb3-rise grid gap-1 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-3 lg:grid-cols-[270px_minmax(0,1fr)]">
            <div className={`rounded-2xl px-5 py-4 sm:p-6 ${LANE_COLOR[lane.key]}`}>
              <h3 className={H3}>{lane.name}</h3>
              <p className="mt-1 text-[15px]">{lane.who}</p>
            </div>
            <ol className="grid gap-1">
              {lane.steps.map((s) => (
                <li
                  key={s.title}
                  className="grid gap-x-5 gap-y-1 rounded-[10px] bg-eb3-pale px-5 py-4 first:rounded-t-2xl last:rounded-b-2xl sm:grid-cols-[minmax(0,1fr)_170px] sm:items-center"
                >
                  <div>
                    <p className="text-lg font-bold leading-snug tracking-[-0.01em]">{s.title}</p>
                    <p className="mt-0.5 text-[15px]">{s.desc}</p>
                  </div>
                  <p className="font-semibold text-eb3-deep sm:text-right">{s.time}</p>
                </li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
    </>
  );
}
