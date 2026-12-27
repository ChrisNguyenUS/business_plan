import { BookOpen, CalendarCheck, CalendarDays, ChartColumnIncreasing, Clock, Hourglass, type LucideIcon } from "lucide-react";
import Link from "@/components/layout/SiteLink";
import type { Locale } from "@/lib/i18n/config";
import { dateLabel, monthLabel } from "@/lib/dol-times/format";
import { timelineBars, type Eb3Timing } from "@/lib/services/eb3-timing";
import { fill, type Eb3Copy } from "./ui";

const TERM_ICONS: LucideIcon[] = [CalendarCheck, BookOpen, Hourglass];
const WORK = "bg-[#8fcfc6]";
const QUEUE = "bg-eb3-sun";

/** Months on one axis. Hidden when a number is missing: no guessed chart. */
export default function Timeline({ timing, copy, locale }: { timing: Eb3Timing; copy: Eb3Copy["process"]; locale: Locale }) {
  const chart = timelineBars(timing);
  const data = [
    timing.dolAsOf && fill(copy.asof_dol, { date: dateLabel(timing.dolAsOf, locale) }),
    timing.queue && fill(copy.asof_visa, { month: monthLabel(timing.queue.month.slice(0, 7), locale) }),
    timing.stages && fill(copy.asof_stages, { date: dateLabel(timing.stages.as_of, locale) }),
  ].filter(Boolean);
  const links = (
    <div>
      {data.length > 0 && <p className="mt-5 text-[15px] leading-normal">{copy.asof} {data.join("; ")}.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {([[`/${locale}/dol-processing-times`, copy.link_dol, Clock], [`/${locale}/visa-bulletin`, copy.link_visa, CalendarDays]] as const).map(([href, text, Icon]) => (
          <Link
            key={href}
            href={href}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-current/45 px-3 py-2 text-center text-[15px] font-semibold leading-snug transition-colors duration-150 hover:bg-current/10 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-eb3-sun"
          >
            <Icon aria-hidden="true" className="size-5 shrink-0" />
            {text}
          </Link>
        ))}
      </div>
    </div>
  );
  if (!chart || !timing.queue) return links;

  const years = Math.ceil(chart.totalMonths / 12);
  const pct = (months: number) => `${(months / (years * 12)) * 100}%`;
  const [before, total, after] = copy.time_title.split("|");
  const [queueBefore, queueAfter] = fill(copy.queue_text, { month: monthLabel(timing.queue.month.slice(0, 7), locale) }).split("{cutoff}");
  return (
    <div className="rounded-2xl bg-eb3-deep p-5 text-white sm:p-8 lg:p-6 xl:p-7">
      <h3 className="text-balance text-2xl font-bold leading-tight tracking-[-0.02em] sm:text-[28px]">
        {before}
        <span className="whitespace-nowrap text-eb3-sun">{fill(total, { years: Math.round(chart.totalMonths / 12) })}</span>
        {after}
      </h3>
      <p className="mt-3 max-w-[72ch] leading-normal">{copy.time_text}</p>

      <figure className="mt-5 rounded-xl border border-white/20 p-4 sm:p-5">
        <figcaption className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm">
          <span className="flex items-center gap-2"><span aria-hidden="true" className={`size-3 rounded-[3px] ${WORK}`} />{copy.legend_work}</span>
          <span className="flex items-center gap-2"><span aria-hidden="true" className={`size-3 rounded-[3px] ${QUEUE}`} />{copy.legend_queue}</span>
          <span className="text-white/80 sm:ml-auto">{copy.chart_note}</span>
        </figcaption>
        <div className="mt-4 grid gap-2.5">
          {chart.bars.map((b) => (
            <div key={b.key} className="grid items-center gap-x-4 gap-y-1 text-[15px] font-medium sm:grid-cols-[116px_minmax(0,1fr)] lg:grid-cols-1 xl:grid-cols-[116px_minmax(0,1fr)]">
              <p>{copy.bars[b.key]}</p>
              <div className="relative h-7 overflow-hidden rounded-md bg-eb3-mid">
                <div
                  className={`eb3-grow absolute inset-y-0 rounded-md ${b.key === "queue" ? QUEUE : WORK}`}
                  style={{ left: pct(b.from), width: pct(b.length) }}
                />
              </div>
            </div>
          ))}
          <div aria-hidden="true" className="relative h-6 text-sm leading-none sm:ml-[132px] lg:ml-0 xl:ml-[132px]">
            {Array.from({ length: years + 1 }, (_, n) => {
              const [number, unit] = fill(copy.axis_year, { n }).split(" ");
              // Where the axis runs edge to edge, the end labels hang inwards to stay in the frame.
              const place = n === 0 ? "-translate-x-2 sm:-translate-x-1/2 lg:-translate-x-2 xl:-translate-x-1/2"
                : n === years ? "translate-x-[calc(8px-100%)]"
                : "-translate-x-1/2";
              return (
                <div key={n} className="absolute top-0" style={{ left: pct(n * 12) }}>
                  <span className="absolute h-1.5 w-px -translate-x-1/2 bg-white/60" />
                  <span className={`absolute top-2.5 whitespace-nowrap ${place}`}>
                    {n === 0 ? copy.axis_start : <>{number}<span className={n < years ? "max-sm:hidden" : ""}>{"\u00a0"}{unit}</span></>}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </figure>

      <div className="mt-5 flex gap-3.5 rounded-xl bg-eb3-sun px-4 py-3.5 text-charcoal sm:px-5">
        <ChartColumnIncreasing aria-hidden="true" className="mt-0.5 size-6 shrink-0" strokeWidth={1.75} />
        <p className="leading-normal">
          {queueBefore}
          <strong className="whitespace-nowrap font-bold">{dateLabel(timing.queue.cutoff, locale)}</strong>
          {queueAfter}
        </p>
      </div>

      <dl className="mt-5 grid gap-4">
        {copy.terms.map((t, i) => {
          const Icon = TERM_ICONS[i];
          return (
            <div key={t.term} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5">
              <Icon aria-hidden="true" className="row-span-2 mt-0.5 size-6 text-eb3-sun" strokeWidth={1.75} />
              <dt className="font-bold leading-snug text-eb3-sun">{t.term}</dt>
              <dd className="col-start-2 mt-0.5 text-[15px] leading-normal">{t.text}</dd>
            </div>
          );
        })}
      </dl>
      {links}
    </div>
  );
}
