import { describe, expect, it } from "vitest";
import { employersOf, jobsByState, parseJobInput, sortJobs, toJobView, type Eb3JobRow } from "./eb3-jobs";

const PREFIX = "https://x.supabase.co/storage/v1/object/public/eb3-jobs/";

function row(over: Partial<Eb3JobRow> = {}): Eb3JobRow {
  return {
    id: "1", title_vi: "Phụ bếp", title_en: "Kitchen helper", employer_name: "Example Foods", city: null, state: "TX",
    industry: "restaurant", wage_hourly: 14.5, english: "basic", housing: "none", openings: 3, status: "open",
    image_url: null, logo_url: null, sort_order: 0, published: true, ...over,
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
    expect(toJobView(row(), "vi")).toMatchObject({ title: "Phụ bếp", wage: "$14,50", place: "Texas" });
    expect(toJobView(row({ city: "Dallas" }), "en")).toMatchObject({ title: "Kitchen helper", wage: "$14.50", place: "Dallas, Texas" });
  });
  it("accepts a numeric column that arrives as text", () => {
    expect(view({ wage_hourly: "16.25" as unknown as number }).wage).toBe("$16,25");
  });
  it("falls back to the industry photo, or none", () => {
    expect(view().photo).toBe("/images/eb3/restaurant.jpg");
    expect(view({ image_url: `${PREFIX}a.jpg` }).photo).toBe(`${PREFIX}a.jpg`);
    expect(view({ industry: "care" }).photo).toBeNull();
  });
});

describe("grouping", () => {
  it("sorts open, soon, closed, then by the admin's order", () => {
    const rows = [row({ id: "c", status: "closed" }), row({ id: "s", status: "soon" }), row({ id: "o2", sort_order: 2 }), row({ id: "o1", sort_order: 1 })];
    expect(sortJobs(rows).map((r) => r.id)).toEqual(["o1", "o2", "s", "c"]);
  });
  it("gives one map group per state and leaves closed jobs out", () => {
    const g = jobsByState([view({ id: "a" }), view({ id: "b" }), view({ id: "c", state: "FL", status: "closed" })]);
    expect(g.map((x) => [x.state, x.jobs.length])).toEqual([["TX", 2]]);
  });
  it("lists each employer once with its logo and places", () => {
    const e = employersOf([view(), view({ employer_name: "example foods", state: "FL", logo_url: "L" }), view({ employer_name: "Gone Inc", status: "closed" })]);
    expect(e).toEqual([{ name: "Example Foods", logo: "L", industry: "restaurant", places: ["Texas", "Florida"] }]);
  });
});

describe("parseJobInput", () => {
  it("accepts a good job, a comma wage and blank optional fields", () => {
    const r = parseJobInput(input({ wage_hourly: "15,75", openings: "", city: " " }), PREFIX);
    expect(r).toMatchObject({ ok: true, value: { wage_hourly: 15.75, openings: null, city: null } });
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
