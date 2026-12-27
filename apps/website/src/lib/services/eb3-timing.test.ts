import { describe, expect, it } from "vitest";
import type { DolSnapshot } from "@/lib/dol-times/types";
import type { Cutoff } from "@/lib/visa-bulletin/categories";
import { eb3Timing, parseStageTimes, stageMonths, timelineBars, type Eb3StageTimes } from "./eb3-timing";

const dol = {
  pwdAsOf: "2026-10-31", permAsOf: "2026-10-31", permDays: { d30: 300, d90: 315, d180: 360 },
  pwdQueues: [{ queue: "PERM", oews: "2026-08", nonOews: "2026-07" }],
  pwdReviews: { redeterminations: {}, centerDirector: {} }, pwdBacklog: {},
} as unknown as DolSnapshot;
const cut = (over: Partial<Cutoff> = {}): Cutoff => ({
  chart: "final_action", category: "EB3_OW", country: "ALL", kind: "date", cutoffDate: "2022-06-01", ...over,
});
const bulletin = (cutoffs: Cutoff[]) => ({ month: "2026-12-01", cutoffs });

const stages: Eb3StageTimes = { prep_min: 1, prep_max: 3, i140_min: 6, i140_max: 9, as_of: "2026-12-25" };

describe("eb3Timing", () => {
  it("reads PERM and the Other Workers queue", () => {
    expect(eb3Timing(dol, bulletin([cut({ category: "EB3", cutoffDate: "2024-06-15" }), cut()]), stages)).toEqual({
      perm: [10, 12], dolAsOf: "2026-10-31", stages, queue: { cutoff: "2022-06-01", month: "2026-12-01", months: 54 },
    });
  });
  it("prefers a Vietnam column when the bulletin has one", () => {
    const t = eb3Timing(null, bulletin([cut(), cut({ country: "VN", cutoffDate: "2021-06-01" })]), stages);
    expect(t.queue?.cutoff).toBe("2021-06-01");
  });
  it("shows no number when a source is missing or the category is unavailable", () => {
    expect(eb3Timing(null, null, null)).toEqual({ perm: null, dolAsOf: null, stages: null, queue: null });
    expect(eb3Timing(dol, bulletin([cut({ kind: "unavailable", cutoffDate: null })]), stages).queue).toBeNull();
  });
});

describe("timelineBars", () => {
  it("starts the queue at PERM filing, so PERM and I-140 are inside it", () => {
    const t = timelineBars(eb3Timing(dol, bulletin([cut()]), stages))!;
    const bar = Object.fromEntries(t.bars.map((b) => [b.key, b]));
    expect(bar.queue.from).toBe(bar.perm.from);
    expect(bar.i140.from).toBe(bar.perm.from + bar.perm.length);
    // 4 months to file, 1 to the receipt, 9 to the decision
    expect(bar.i140.length).toBe(14);
    // 3 months to file, then a 54-month line; no wage step before it
    expect(bar.queue.from).toBe(3);
    expect(t.totalMonths).toBe(57);
  });
  it("is hidden when any number is missing", () => {
    expect(timelineBars(eb3Timing(dol, null, stages))).toBeNull();
    expect(timelineBars(eb3Timing(dol, bulletin([cut()]), null))).toBeNull();
  });
});

describe("stageMonths", () => {
  it("prints every wait of the process, equal ends once", () => {
    expect(stageMonths(eb3Timing(dol, null, stages))).toEqual({ prep: "1–3", perm: "10–12", filing: "2–4", receipt: "1", i140: "6–9" });
    expect(stageMonths(eb3Timing(dol, null, { ...stages, i140_min: 9 })).i140).toBe("9");
  });
  it("leaves out what is unknown", () => {
    expect(stageMonths(eb3Timing(null, null, null))).toEqual({ filing: "2–4", receipt: "1" });
  });
});

describe("parseStageTimes", () => {
  it("accepts form text", () => {
    expect(parseStageTimes(Object.fromEntries(Object.entries(stages).map(([k, v]) => [k, String(v)])))).toEqual({ ok: true, value: stages });
  });
  it("refuses blanks, reversed ranges and a bad date", () => {
    expect(parseStageTimes({ ...stages, i140_min: "" }).ok).toBe(false);
    expect(parseStageTimes({ ...stages, prep_min: 7 }).ok).toBe(false);
    expect(parseStageTimes({ ...stages, as_of: "25/12/2026" }).ok).toBe(false);
  });
});
