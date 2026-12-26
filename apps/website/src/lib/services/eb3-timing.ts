// Real durations for the EB-3 process, from the data the site already keeps:
// DOL processing times (PWD, PERM) and the Visa Bulletin (EB-3 Other Workers).
import { daysToMonths, monthsBetween, ymOf } from "@/lib/dol-times/format";
import type { DolSnapshot } from "@/lib/dol-times/types";
import type { Cutoff } from "@/lib/visa-bulletin/categories";

/** Months for the stages without a data feed; the admin edits them (eb3_stage_times). */
export interface Eb3StageTimes {
  prep_min: number; prep_max: number;
  i140_min: number; i140_max: number;
  nvc_min: number; nvc_max: number;
  /** Day someone last checked them ("2026-12-25") */
  as_of: string;
}

/** 20 CFR 656.17: a 30-day job order plus 30 quiet days before filing. */
export const RECRUIT_MONTHS = 2;

export interface Eb3Timing {
  /** PWD wait in months: [low, high] */
  pwd: [number, number] | null;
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

/** Months per stage as the page prints them ("14–17"); a missing number is left out. */
export function stageMonths(t: Eb3Timing): Record<string, string> {
  const out: Record<string, string> = {};
  const put = (key: string, low: number, high: number) => { out[key] = low === high ? String(low) : `${low}–${high}`; };
  if (t.pwd) put("pwd", ...t.pwd);
  if (t.perm) put("perm", ...t.perm);
  if (t.pwd && t.perm) put("labor", t.pwd[0] + RECRUIT_MONTHS + t.perm[0], t.pwd[1] + RECRUIT_MONTHS + t.perm[1]);
  if (t.stages) {
    put("prep", t.stages.prep_min, t.stages.prep_max);
    put("i140", t.stages.i140_min, t.stages.i140_max);
    put("nvc", t.stages.nvc_min, t.stages.nvc_max);
  }
  return out;
}

const STAGE_KEYS = ["prep_min", "prep_max", "i140_min", "i140_max", "nvc_min", "nvc_max"] as const;

/** Validates what the admin types for the stage times. */
export function parseStageTimes(raw: Record<string, unknown>): { ok: true; value: Eb3StageTimes } | { ok: false; errors: string[] } {
  const n = Object.fromEntries(STAGE_KEYS.map((k) => [k, String(raw[k] ?? "").trim() === "" ? NaN : Number(raw[k])])) as Record<(typeof STAGE_KEYS)[number], number>;
  const errors: string[] = [];
  if (STAGE_KEYS.some((k) => !Number.isInteger(n[k]) || n[k] < 0 || n[k] > 120)) errors.push("Số tháng phải là số nguyên từ 0 đến 120.");
  else if (n.prep_min > n.prep_max || n.i140_min > n.i140_max || n.nvc_min > n.nvc_max) errors.push("Số tháng ít nhất không được lớn hơn số nhiều nhất.");
  const as_of = String(raw.as_of ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(as_of) || Number.isNaN(Date.parse(as_of))) errors.push("Ngày kiểm tra số liệu: chưa đúng.");
  return errors.length ? { ok: false, errors } : { ok: true, value: { ...n, as_of } };
}

export interface TimelineBar { key: "prep" | "perm" | "i140" | "queue"; from: number; length: number }

/** Bars for the chart, in months from the start. The queue starts when PERM is
 *  filed (the priority date), so PERM and I-140 run inside it, not before it. */
export function timelineBars(t: Eb3Timing): { bars: TimelineBar[]; totalMonths: number } | null {
  if (!t.pwd || !t.perm || !t.queue || !t.stages) return null;
  const i140 = t.stages.i140_max;
  const prep = t.pwd[1] + RECRUIT_MONTHS;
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
