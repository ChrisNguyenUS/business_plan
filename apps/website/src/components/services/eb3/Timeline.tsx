import Link from "@/components/layout/SiteLink";
import type { Locale } from "@/lib/i18n/config";
import { dateLabel, monthLabel } from "@/lib/dol-times/format";
import { timelineBars, type Eb3Timing } from "@/lib/services/eb3-timing";
import { fill, type Eb3Copy } from "./ui";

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
    {data.length > 0 && <p className="mt-5 text-[15px]">{copy.asof} {data.join("; ")}.</p>}
    <p className="mt-3 flex flex-wrap gap-x-6 gap-y-2 font-semibold">
      <Link href={`/${locale}/dol-processing-times`} className="underline underline-offset-4">{copy.link_dol}</Link>
      <Link href={`/${locale}/visa-bulletin`} className="underline underline-offset-4">{copy.link_visa}</Link>
    </p>
    </div>
  );
  if (!chart || !timing.queue) return links;

  const years = Math.ceil(chart.totalMonths / 12);
  const pct = (months: number) => `${(months / (years * 12)) * 100}%`;
  return (
    <div className="rounded-2xl bg-eb3-deep p-6 text-white sm:p-8 lg:sticky lg:top-24">
      <h3 className="text-2xl font-bold tracking-[-0.02em] sm:text-[28px]">
        {fill(copy.time_title, { years: Math.round(chart.totalMonths / 12) })}
      </h3>
      <p className="mt-3 max-w-[72ch]">{copy.time_text}</p>
      <div className="mt-7 grid gap-2">
        {chart.bars.map((b) => (
          <div key={b.key} className="grid items-center gap-x-4 gap-y-1 text-[15px] sm:grid-cols-[130px_minmax(0,1fr)]">
            <p>{copy.bars[b.key]}</p>
            <div className="relative h-9 overflow-hidden rounded-lg bg-eb3-mid">
              <div
                className={`eb3-grow absolute inset-y-0 rounded-lg ${b.key === "queue" ? "bg-eb3-sun" : "bg-[#8fcfc6]"}`}
                style={{ left: pct(b.from), width: pct(b.length) }}
              />
            </div>
          </div>
        ))}
        <div aria-hidden="true" className="flex justify-between text-sm sm:ml-[146px]">
          {Array.from({ length: years + 1 }, (_, n) => (
            <span key={n}>{n === 0 ? copy.axis_start : fill(copy.axis_year, { n })}</span>
          ))}
        </div>
      </div>
      <dl className="mt-7 grid gap-4">
        {copy.terms.map((t) => (
          <div key={t.term}>
            <dt className="font-bold text-eb3-sun">{t.term}</dt>
            <dd className="mt-1 text-[15px]">{t.text}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 max-w-[72ch]">
        {fill(copy.queue_text, {
          month: monthLabel(timing.queue.month.slice(0, 7), locale),
          cutoff: dateLabel(timing.queue.cutoff, locale),
        })}
      </p>
      {links}
    </div>
  );
}
