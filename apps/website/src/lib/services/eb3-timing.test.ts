import { describe, expect, it } from "vitest";
import type { DolSnapshot } from "@/lib/dol-times/types";
import type { Cutoff } from "@/lib/visa-bulletin/categories";
import { eb3Timing, timelineBars } from "./eb3-timing";

const dol = {
  pwdAsOf: "2026-10-31", permAsOf: "2026-10-31", permDays: { d30: 300, d90: 315, d180: 360 },
  pwdQueues: [{ queue: "PERM", oews: "2026-08", nonOews: "2026-07" }],
  pwdReviews: { redeterminations: {}, centerDirector: {} }, pwdBacklog: {},
} as unknown as DolSnapshot;
const cut = (over: Partial<Cutoff> = {}): Cutoff => ({
  chart: "final_action", category: "EB3_OW", country: "ALL", kind: "date", cutoffDate: "2022-06-01", ...over,
});
const bulletin = (cutoffs: Cutoff[]) => ({ month: "2026-12-01", cutoffs });

describe("eb3Timing", () => {
  it("reads PWD, PERM and the Other Workers queue", () => {
    expect(eb3Timing(dol, bulletin([cut({ category: "EB3", cutoffDate: "2024-06-15" }), cut()]))).toEqual({
      pwd: [2, 3], perm: [10, 12], queue: { cutoff: "2022-06-01", month: "2026-12-01", months: 54 },
    });
  });
  it("prefers a Vietnam column when the bulletin has one", () => {
    const t = eb3Timing(null, bulletin([cut(), cut({ country: "VN", cutoffDate: "2021-06-01" })]));
    expect(t.queue?.cutoff).toBe("2021-06-01");
  });
  it("shows no number when a source is missing or the category is unavailable", () => {
    expect(eb3Timing(null, null)).toEqual({ pwd: null, perm: null, queue: null });
    expect(eb3Timing(dol, bulletin([cut({ kind: "unavailable", cutoffDate: null })])).queue).toBeNull();
  });
});

describe("timelineBars", () => {
  it("starts the queue at PERM filing, so PERM and I-140 are inside it", () => {
    const t = timelineBars(eb3Timing(dol, bulletin([cut()])))!;
    const bar = Object.fromEntries(t.bars.map((b) => [b.key, b]));
    expect(bar.queue.from).toBe(bar.perm.from);
    expect(bar.i140.from).toBe(bar.perm.from + bar.perm.length);
    expect(t.totalMonths).toBe(59);
  });
  it("is hidden when any number is missing", () => {
    expect(timelineBars(eb3Timing(dol, null))).toBeNull();
  });
});
