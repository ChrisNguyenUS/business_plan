import { describe, expect, it } from "vitest";
import { parseJobInput, sortJobs, toJobView, type Eb3JobRow } from "./eb3-jobs";

const PREFIX = "https://x.supabase.co/storage/v1/object/public/eb3-jobs/";

function row(over: Partial<Eb3JobRow> = {}): Eb3JobRow {
  return {
    id: "1", title_vi: "Phụ bếp", title_en: "Kitchen helper", employer_name: "Example Foods", city: null, state: "TX",
    industry: "restaurant", wage_hourly: 14.5, english: "basic", housing: "none", openings: 3, status: "open",
    image_url: null, logo_url: null, sort_order: 0, published: true,
    more_states: [], wage_max: null, summary_vi: null, summary_en: null, updated_at: "2026-12-25T10:00:00Z", ...over,
  };
}
const view = (over: Partial<Eb3JobRow> = {}) => toJobView(row(over), "vi");
const input = (over: Record<string, unknown> = {}) => {
  const { id, ...rest } = row();
  void id;
  return { ...rest, ...over };
};

describe("toJobView", () => {
  it("uses the page language for the title and the wage", () => {
    expect(toJobView(row(), "vi")).toMatchObject({ title: "Phụ bếp", wage: "$14.50", place: "Texas" });
    expect(toJobView(row({ city: "Dallas" }), "en")).toMatchObject({ title: "Kitchen helper", wage: "$14.50", place: "Dallas, Texas" });
  });
  it("accepts a numeric column that arrives as text", () => {
    expect(view({ wage_hourly: "16.25" as unknown as number }).wage).toBe("$16.25");
  });
  it("shows a wage range, several states and the description", () => {
    expect(view({
      state: "SC", more_states: ["NC"], wage_hourly: 16, wage_max: 19, summary_vi: "Phục vụ\n\n Bếp ",
    })).toMatchObject({
      place: "South Carolina / North Carolina", states: ["SC", "NC"], wage: "$16–$19",
      points: ["Phục vụ", "Bếp"], updated: "2026-12-25",
    });
  });
  it("falls back to the industry photo, or none", () => {
    expect(view().photo).toBe("/images/eb3/restaurant.jpg");
    expect(view({ image_url: `${PREFIX}a.jpg` }).photo).toBe(`${PREFIX}a.jpg`);
    expect(view({ industry: "care" }).photo).toBeNull();
  });
});

describe("illustrations", () => {
  it("labels our own pictures, not the ones uploaded in admin", () => {
    expect(view().stockPhoto).toBe(true);
    expect(view({ image_url: "/images/eb3/jobs/a.webp" }).stockPhoto).toBe(true);
    expect(view({ image_url: `${PREFIX}a.jpg` }).stockPhoto).toBe(false);
  });
  it("lets the admin save a job that uses one", () => {
    expect(parseJobInput(input({ image_url: "/images/eb3/jobs/a.webp" }), PREFIX).ok).toBe(true);
  });
});

describe("sortJobs", () => {
  it("sorts open, unconfirmed, soon, closed, then by the admin's order", () => {
    const rows = [row({ id: "c", status: "closed" }), row({ id: "s", status: "soon" }), row({ id: "l", status: "listed" }), row({ id: "o2", sort_order: 2 }), row({ id: "o1", sort_order: 1 })];
    expect(sortJobs(rows).map((r) => r.id)).toEqual(["o1", "o2", "l", "s", "c"]);
  });
});

describe("parseJobInput", () => {
  it("accepts a good job, a comma wage and blank optional fields", () => {
    const r = parseJobInput(input({ wage_hourly: "15,75", openings: "", city: " " }), PREFIX);
    expect(r).toMatchObject({ ok: true, value: { wage_hourly: 15.75, openings: null, city: null } });
  });
  it("cleans states and the description", () => {
    const r = parseJobInput(input({ more_states: ["TX", "NC", "NC"], summary_vi: " a \n\n b", wage_max: "19" }), PREFIX);
    expect(r).toMatchObject({ ok: true, value: { more_states: ["NC"], summary_vi: "a\nb", wage_max: 19 } });
  });
  it("refuses a top wage below the wage and an unknown state", () => {
    const r = parseJobInput(input({ wage_max: "10", more_states: ["ZZ"] }), PREFIX);
    expect(r.ok ? [] : r.errors).toHaveLength(2);
  });
  it("requires titles, employer and state", () => {
    const r = parseJobInput(input({ title_vi: "", title_en: " ", employer_name: "", state: "ZZ" }), PREFIX);
    expect(r.ok ? [] : r.errors).toHaveLength(4);
  });
  it("refuses bad numbers, unknown options and images from elsewhere", () => {
    expect(parseJobInput(input({ wage_hourly: "abc" }), PREFIX).ok).toBe(false);
    expect(parseJobInput(input({ openings: 1.5 }), PREFIX).ok).toBe(false);
    expect(parseJobInput(input({ status: "hidden" }), PREFIX).ok).toBe(false);
    expect(parseJobInput(input({ state: "toString" }), PREFIX).ok).toBe(false);
    expect(parseJobInput(input({ image_url: "https://evil.example/a.jpg" }), PREFIX).ok).toBe(false);
  });
  it("only publishes on an explicit true", () => {
    const r = parseJobInput(input({ published: "yes" }), PREFIX);
    expect(r.ok && r.value.published).toBe(false);
  });
});
