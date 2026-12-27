// Real durations for the EB-3 process, from the data the site already keeps:
// DOL processing times (PERM) and the Visa Bulletin (EB-3 Other Workers).
import { daysToMonths, monthsBetween, ymOf } from "@/lib/dol-times/format";
import type { DolSnapshot } from "@/lib/dol-times/types";
import type { Cutoff } from "@/lib/visa-bulletin/categories";

/** Months for the stages without a data feed; the admin edits them (eb3_stage_times). */
export interface Eb3StageTimes {
  prep_min: number; prep_max: number;
  i140_min: number; i140_max: number;
  /** Day someone last checked them ("2026-12-25") */
  as_of: string;
}

/** Months from the certification to filing I-140, and from filing to the receipt
 *  (owner's process chart, 2026-12-27). The petition must go in within 180 days. */
export const I140_FILING_MONTHS: [number, number] = [2, 4];
export const I140_RECEIPT_MONTHS = 1;

export interface Eb3Timing {
  /** PERM review in months: [low, high] */
  perm: [number, number] | null;
  /** Day of the DOL numbers */
  dolAsOf: string | null;
  stages: Eb3StageTimes | null;
  queue: {
    /** Priority dates before this day are being served ("2022-06-01") */
    cutoff: string;
    /** Bulletin month ("2026-12-01") */
    month: string;
    /** Distance between the two */
    months: number;
  } | null;
}

export function eb3Timing(dol: DolSnapshot | null, bulletin: { month: string; cutoffs: Cutoff[] } | null, stages: Eb3StageTimes | null): Eb3Timing {
  const days = dol ? [dol.permDays.d30, dol.permDays.d90, dol.permDays.d180] : [];

  // Vietnam has its own column only in some years; otherwise "all other areas".
  const row = (country: "VN" | "ALL") =>
    bulletin?.cutoffs.find((c) => c.chart === "final_action" && c.category === "EB3_OW" && c.country === country);
  const cutoff = row("VN") ?? row("ALL");

  return {
    perm: days.length ? [daysToMonths(Math.min(...days)), daysToMonths(Math.max(...days))] : null,
    dolAsOf: dol?.permAsOf ?? null,
    stages,
    queue: bulletin && cutoff?.kind === "date" && cutoff.cutoffDate
      ? {
          cutoff: cutoff.cutoffDate,
          month: bulletin.month,
          months: Math.max(0, monthsBetween(ymOf(cutoff.cutoffDate), ymOf(bulletin.month))),
        }
      : null,
  };
}

/** Months per wait as the page prints them ("10–12"); a missing number is left out. */
export function stageMonths(t: Eb3Timing): Record<string, string> {
  const out: Record<string, string> = { filing: I140_FILING_MONTHS.join("–"), receipt: String(I140_RECEIPT_MONTHS) };
  const put = (key: string, low: number, high: number) => { out[key] = low === high ? String(low) : `${low}–${high}`; };
  if (t.perm) put("perm", ...t.perm);
  if (t.stages) {
    put("prep", t.stages.prep_min, t.stages.prep_max);
    put("i140", t.stages.i140_min, t.stages.i140_max);
  }
  return out;
}

const STAGE_KEYS = ["prep_min", "prep_max", "i140_min", "i140_max"] as const;

/** Validates what the admin types for the stage times. */
export function parseStageTimes(raw: Record<string, unknown>): { ok: true; value: Eb3StageTimes } | { ok: false; errors: string[] } {
  const n = Object.fromEntries(STAGE_KEYS.map((k) => [k, String(raw[k] ?? "").trim() === "" ? NaN : Number(raw[k])])) as Record<(typeof STAGE_KEYS)[number], number>;
  const errors: string[] = [];
  if (STAGE_KEYS.some((k) => !Number.isInteger(n[k]) || n[k] < 0 || n[k] > 120)) errors.push("Số tháng phải là số nguyên từ 0 đến 120.");
  else if (n.prep_min > n.prep_max || n.i140_min > n.i140_max) errors.push("Số tháng ít nhất không được lớn hơn số nhiều nhất.");
  const as_of = String(raw.as_of ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(as_of) || Number.isNaN(Date.parse(as_of))) errors.push("Ngày kiểm tra số liệu: chưa đúng.");
  return errors.length ? { ok: false, errors } : { ok: true, value: { ...n, as_of } };
}

export interface TimelineBar { key: "prep" | "perm" | "i140" | "queue"; from: number; length: number }

/** Bars for the chart, in months from the start. The queue starts when PERM is
 *  filed (the priority date), so PERM and I-140 run inside it, not before it. */
export function timelineBars(t: Eb3Timing): { bars: TimelineBar[]; totalMonths: number } | null {
  if (!t.perm || !t.queue || !t.stages) return null;
  const i140 = I140_FILING_MONTHS[1] + I140_RECEIPT_MONTHS + t.stages.i140_max;
  const prep = t.stages.prep_max;
  const perm = t.perm[1];
  const totalMonths = prep + Math.max(t.queue.months, perm + i140);
  return {
    bars: [
      { key: "prep", from: 0, length: prep },
      { key: "perm", from: prep, length: perm },
      { key: "i140", from: prep + perm, length: i140 },
      { key: "queue", from: prep, length: t.queue.months },
    ],
    totalMonths,
  };
}
