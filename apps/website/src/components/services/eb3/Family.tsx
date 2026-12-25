"use client";

import { useState } from "react";
import { H2, LEAD, fill, type Eb3Copy } from "./ui";

const MAX_CHILDREN = 6;
const KIDS = [190, 155, 125, 170, 140, 115];

/** A flat figure `h` units tall, standing on the bottom of a 270-unit box. */
function Person({ h, fill: color, skirt }: { h: number; fill: string; skirt?: boolean }) {
  const top = 270 - h;
  const half = h * 0.17;
  const mid = h * 0.21;
  const body = skirt ? `L${h * 0.4} ${top + h * 0.72}H${h * 0.02}Z` : `V${top + h * 0.66}H${mid - half}Z`;
  return (
    <svg viewBox={`0 0 ${h * 0.42} 270`} className="eb3-pop h-full min-w-0 shrink" aria-hidden="true">
      <g fill={color}>
        <circle cx={mid} cy={top + h * 0.11} r={h * 0.1} />
        <path d={`M${mid - half} ${top + h * 0.3}q0-${h * 0.07} ${half}-${h * 0.07}t${half} ${h * 0.07}${body}`} />
        <path d={`M${h * 0.1} ${top + h * 0.6}h${h * 0.09}V270h-${h * 0.09}zM${h * 0.23} ${top + h * 0.6}h${h * 0.09}V270h-${h * 0.09}z`} />
      </g>
    </svg>
  );
}

export default function Family({ copy }: { copy: Eb3Copy["family"] }) {
  const [spouse, setSpouse] = useState(1);
  const [children, setChildren] = useState(2);
  const total = 1 + spouse + children;
  const rows = [
    { label: copy.spouse, value: spouse, set: setSpouse, max: 1 },
    { label: copy.children, value: children, set: setChildren, max: MAX_CHILDREN },
  ];
  const round =
    "flex size-12 items-center justify-center rounded-full bg-charcoal text-2xl leading-none text-white transition-[scale,opacity] duration-150 active:scale-95 disabled:cursor-default disabled:opacity-30 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-eb3-deep";
  return (
    <div className="grid items-end gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div>
        <h2 className={H2}>{copy.title}</h2>
        <p className={LEAD}>{copy.sub}</p>
        <div className="mt-8 grid max-w-[400px] gap-3.5">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center gap-3 font-semibold">
              <span className="mr-auto">{r.label}</span>
              <button type="button" className={round} disabled={r.value === 0} aria-label={fill(copy.remove, { what: r.label })} onClick={() => r.set(r.value - 1)}>−</button>
              <output className="w-7 text-center text-xl">{r.value}</output>
              <button type="button" className={round} disabled={r.value === r.max} aria-label={fill(copy.add, { what: r.label })} onClick={() => r.set(r.value + 1)}>+</button>
            </div>
          ))}
        </div>
      </div>
      <div>
        <div className="flex h-[200px] items-end gap-1.5 sm:h-[270px] sm:gap-3">
          <Person h={262} fill="#0f3f3a" />
          {spouse === 1 && <Person h={244} fill="#247a71" skirt />}
          {KIDS.slice(0, children).map((h, i) => (
            <Person key={h} h={h} fill={i % 2 ? "#1a1a1a" : "#247a71"} skirt={i % 2 === 1} />
          ))}
        </div>
        <p aria-live="polite" className="mt-5 text-xl font-semibold leading-snug tracking-[-0.01em] sm:text-[22px]">
          {total === 1 ? copy.alone : fill(copy.together, { n: total })}
        </p>
      </div>
    </div>
  );
}
