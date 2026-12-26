"use client";

import { useState } from "react";
import { Info, UserRound } from "lucide-react";
import { useJobPick } from "./JobPick";
import { H2, fill, type Eb3Copy } from "./ui";

const MAX_CHILDREN = 6;

export default function Family({ copy }: { copy: Eb3Copy["family"] }) {
  const { setCompanions } = useJobPick();
  const [spouse, setSpouse] = useState(1);
  const [children, setChildren] = useState(2);
  const rows = [
    { label: copy.spouse, value: spouse, max: 1, set: (n: number) => { setSpouse(n); setCompanions(n + children); } },
    { label: copy.children, value: children, max: MAX_CHILDREN, set: (n: number) => { setChildren(n); setCompanions(spouse + n); } },
  ];
  const round =
    "flex size-12 items-center justify-center rounded-full bg-eb3-pale text-2xl leading-none text-eb3-deep transition-[scale,opacity,background-color] duration-150 hover:bg-[#d3e8e4] active:scale-95 disabled:cursor-default disabled:opacity-35 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary";
  return (
    <div>
      <h2 className={H2}>{copy.title}</h2>
      <div className="mt-6 grid gap-5 sm:grid-cols-[minmax(0,1fr)_200px]">
        <div className="grid content-center gap-2 font-medium">
          <div className="flex min-h-12 items-center justify-between gap-3">
            <span>{copy.worker}</span>
            <span className="w-[140px] text-center text-xl font-bold">1</span>
          </div>
          {rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-3">
              <span>{r.label}</span>
              <div className="flex w-[140px] items-center justify-between">
                <button type="button" className={round} disabled={r.value === 0} aria-label={fill(copy.remove, { what: r.label })} onClick={() => r.set(r.value - 1)}>−</button>
                <output className="text-xl font-bold">{r.value}</output>
                <button type="button" className={round} disabled={r.value === r.max} aria-label={fill(copy.add, { what: r.label })} onClick={() => r.set(r.value + 1)}>+</button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-col items-center justify-center rounded-2xl bg-eb3-sun p-5 text-center">
          <div aria-hidden="true" className="flex min-h-10 flex-wrap items-end justify-center gap-0.5 text-eb3-deep">
            {Array.from({ length: 1 + spouse }, (_, i) => <UserRound key={`a${i}`} className="size-9" strokeWidth={2.2} />)}
            {Array.from({ length: children }, (_, i) => <UserRound key={`c${i}`} className="size-6" strokeWidth={2.4} />)}
          </div>
          <p className="mt-3 text-[15px]">{copy.total}</p>
          <p aria-live="polite" className="text-[28px] font-bold leading-tight tracking-[-0.02em]">{fill(copy.people, { n: 1 + spouse + children })}</p>
        </div>
      </div>
      <p className="mt-5 flex gap-3 rounded-xl bg-eb3-pale p-4 text-[15px]">
        <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        {copy.note}
      </p>
    </div>
  );
}
