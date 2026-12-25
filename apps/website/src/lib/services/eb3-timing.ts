// Real durations for the EB-3 process, from the data the site already keeps:
// DOL processing times (PWD, PERM) and the Visa Bulletin (EB-3 Other Workers).
import { daysToMonths, monthsBetween, ymOf } from "@/lib/dol-times/format";
import type { DolSnapshot } from "@/lib/dol-times/types";
import type { Cutoff } from "@/lib/visa-bulletin/categories";

/** Regular I-140 processing for EB-3 Other Workers, in months. USCIS publishes no
 *  feed; read from two published summaries of its table on 2026-12-25. Re-check
 *  at https://egov.uscis.gov/processing-times/ */
export const I140_MONTHS = 9;
/** 20 CFR 656.17: a 30-day job order plus 30 quiet days before filing. */
export const RECRUIT_MONTHS = 2;

export interface Eb3Timing {
  /** PWD wait in months: [low, high] */
  pwd: [number, number] | null;
  /** PERM review in months: [low, high] */
  perm: [number, number] | null;
  queue: {
    /** Priority dates before this day are being served ("2022-06-01") */
    cutoff: string;
    /** Bulletin month ("2026-12-01") */
    month: string;
    /** Distance between the two */
    months: number;
  } | null;
}

export function eb3Timing(dol: DolSnapshot | null, bulletin: { month: string; cutoffs: Cutoff[] } | null): Eb3Timing {
  const days = dol ? [dol.permDays.d30, dol.permDays.d90, dol.permDays.d180] : [];
  const pwdRow = dol?.pwdQueues.find((q) => q.queue === "PERM");
  const pwdLags = dol && pwdRow
    ? [pwdRow.oews, pwdRow.nonOews].flatMap((ym) => (ym ? [monthsBetween(ym, ymOf(dol.pwdAsOf))] : []))
    : [];

  // Vietnam has its own column only in some years; otherwise "all other areas".
  const row = (country: "VN" | "ALL") =>
    bulletin?.cutoffs.find((c) => c.chart === "final_action" && c.category === "EB3_OW" && c.country === country);
  const cutoff = row("VN") ?? row("ALL");

  return {
    pwd: pwdLags.length ? [Math.max(1, Math.min(...pwdLags)), Math.max(1, ...pwdLags)] : null,
    perm: days.length ? [daysToMonths(Math.min(...days)), daysToMonths(Math.max(...days))] : null,
    queue: bulletin && cutoff?.kind === "date" && cutoff.cutoffDate
      ? {
          cutoff: cutoff.cutoffDate,
          month: bulletin.month,
          months: Math.max(0, monthsBetween(ymOf(cutoff.cutoffDate), ymOf(bulletin.month))),
        }
      : null,
  };
}

export interface TimelineBar { key: "prep" | "perm" | "i140" | "queue"; from: number; length: number }

/** Bars for the chart, in months from the start. The queue starts when PERM is
 *  filed (the priority date), so PERM and I-140 run inside it, not before it. */
export function timelineBars(t: Eb3Timing): { bars: TimelineBar[]; totalMonths: number } | null {
  if (!t.pwd || !t.perm || !t.queue) return null;
  const prep = t.pwd[1] + RECRUIT_MONTHS;
  const perm = t.perm[1];
  const totalMonths = prep + Math.max(t.queue.months, perm + I140_MONTHS);
  return {
    bars: [
      { key: "prep", from: 0, length: prep },
      { key: "perm", from: prep, length: perm },
      { key: "i140", from: prep + perm, length: I140_MONTHS },
      { key: "queue", from: prep, length: t.queue.months },
    ],
    totalMonths,
  };
}
