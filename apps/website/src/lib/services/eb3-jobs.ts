// EB-3 job list: types, admin input validation and the grouping the public page
// needs. Pure: no React, no database.
import { US_STATE_NAMES } from "./eb3-state-names";

export const EB3_INDUSTRIES = ["food", "restaurant", "hotel", "manufacturing", "warehouse", "farm", "care", "other"] as const;
export const EB3_JOB_STATUSES = ["open", "soon", "closed"] as const;
export const EB3_JOB_ENGLISH = ["none", "basic", "conversational"] as const;
export const EB3_JOB_HOUSING = ["none", "help", "provided"] as const;

export type Eb3Industry = (typeof EB3_INDUSTRIES)[number];
export type Eb3JobStatus = (typeof EB3_JOB_STATUSES)[number];

/** A row of eb3_jobs, minus timestamps. */
export interface Eb3JobRow {
  id: string;
  title_vi: string;
  title_en: string;
  employer_name: string;
  city: string | null;
  state: string;
  industry: Eb3Industry;
  wage_hourly: number | null;
  english: (typeof EB3_JOB_ENGLISH)[number];
  housing: (typeof EB3_JOB_HOUSING)[number];
  openings: number | null;
  status: Eb3JobStatus;
  image_url: string | null;
  logo_url: string | null;
  sort_order: number;
  published: boolean;
}

export type Eb3JobInput = Omit<Eb3JobRow, "id">;

export const EB3_JOB_COLUMNS =
  "id,title_vi,title_en,employer_name,city,state,industry,wage_hourly,english,housing,openings,status,image_url,logo_url,sort_order,published";

/** Default photo per industry, used when a job has no photo of its own. */
const INDUSTRY_PHOTO: Partial<Record<Eb3Industry, string>> = {
  food: "/images/eb3/food.jpg",
  restaurant: "/images/eb3/restaurant.jpg",
  hotel: "/images/eb3/hotel.jpg",
  manufacturing: "/images/eb3/manufacturing.jpg",
  warehouse: "/images/eb3/warehouse.jpg",
  farm: "/images/eb3/farm.jpg",
};

/** What the public page shows for one job, in one language. */
export interface Eb3JobView {
  id: string;
  title: string;
  employer: string;
  /** "Dalton, Georgia" or "Georgia" */
  place: string;
  state: string;
  industry: Eb3Industry;
  wage: string | null;
  english: Eb3JobRow["english"];
  housing: Eb3JobRow["housing"];
  openings: number | null;
  status: Eb3JobStatus;
  photo: string | null;
  /** true when the photo is the industry default, not this workplace */
  stockPhoto: boolean;
  logo: string | null;
}

export function formatWage(amount: number, locale: "vi" | "en"): string {
  const text = amount.toFixed(2);
  return `$${locale === "vi" ? text.replace(".", ",") : text}`;
}

export function toJobView(r: Eb3JobRow, locale: "vi" | "en"): Eb3JobView {
  const stateName = US_STATE_NAMES[r.state] ?? r.state;
  return {
    id: r.id,
    title: locale === "vi" ? r.title_vi : r.title_en,
    employer: r.employer_name,
    place: r.city ? `${r.city}, ${stateName}` : stateName,
    state: r.state,
    industry: r.industry,
    // numeric columns can arrive as strings from PostgREST
    wage: r.wage_hourly === null ? null : formatWage(Number(r.wage_hourly), locale),
    english: r.english,
    housing: r.housing,
    openings: r.openings,
    status: r.status,
    photo: r.image_url ?? INDUSTRY_PHOTO[r.industry] ?? null,
    stockPhoto: !r.image_url,
    logo: r.logo_url,
  };
}

const STATUS_RANK: Record<Eb3JobStatus, number> = { open: 0, soon: 1, closed: 2 };

/** Open first, then coming soon, then closed; the admin's order inside each. */
export function sortJobs<T extends { status: Eb3JobStatus; sort_order: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.sort_order - b.sort_order);
}

/** Jobs that are not closed, grouped by state: one pin on the map per state. */
export function jobsByState(jobs: Eb3JobView[]): { state: string; jobs: Eb3JobView[] }[] {
  const groups = new Map<string, Eb3JobView[]>();
  for (const job of jobs) {
    if (job.status === "closed") continue;
    groups.set(job.state, [...(groups.get(job.state) ?? []), job]);
  }
  return [...groups].map(([state, list]) => ({ state, jobs: list }));
}

export interface Eb3Employer {
  name: string;
  logo: string | null;
  industry: Eb3Industry;
  places: string[];
}

/** Employers behind the jobs that are not closed, one entry per name. */
export function employersOf(jobs: Eb3JobView[]): Eb3Employer[] {
  const byName = new Map<string, Eb3Employer>();
  for (const job of jobs) {
    if (job.status === "closed") continue;
    const key = job.employer.trim().toLowerCase();
    const seen = byName.get(key);
    if (!seen) {
      byName.set(key, { name: job.employer, logo: job.logo, industry: job.industry, places: [job.place] });
      continue;
    }
    seen.logo ??= job.logo;
    if (!seen.places.includes(job.place)) seen.places.push(job.place);
  }
  return [...byName.values()];
}

export type Eb3JobParse = { ok: true; value: Eb3JobInput } | { ok: false; errors: string[] };

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** Validates what the admin form sends. `storagePrefix` is where uploaded photos live. */
export function parseJobInput(raw: Record<string, unknown>, storagePrefix: string): Eb3JobParse {
  const errors: string[] = [];
  const required = (field: string, label: string) => {
    const v = text(raw[field]);
    if (!v || v.length > 120) errors.push(`${label}: bắt buộc, tối đa 120 ký tự.`);
    return v;
  };
  const optionalNumber = (field: string, label: string, ok: (n: number) => boolean) => {
    const v = raw[field];
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).trim().replace(",", "."));
    if (!Number.isFinite(n) || !ok(n)) {
      errors.push(`${label}: số không hợp lệ.`);
      return null;
    }
    return n;
  };
  const image = (field: string, label: string) => {
    const v = text(raw[field]);
    if (!v) return null;
    if (!v.startsWith(storagePrefix) || v.length > 500) {
      errors.push(`${label}: phải tải lên từ trang này.`);
      return null;
    }
    return v;
  };

  const title_vi = required("title_vi", "Tên việc (tiếng Việt)");
  const title_en = required("title_en", "Tên việc (tiếng Anh)");
  const employer_name = required("employer_name", "Chủ lao động");
  const city = text(raw.city);
  if (city.length > 80) errors.push("Thành phố: tối đa 80 ký tự.");
  const state = text(raw.state);
  if (!Object.hasOwn(US_STATE_NAMES, state)) errors.push("Tiểu bang: chưa chọn.");
  const wage = optionalNumber("wage_hourly", "Lương mỗi giờ", (n) => n > 0 && n < 200);
  const openings = optionalNumber("openings", "Số người cần tuyển", (n) => Number.isInteger(n) && n >= 1 && n <= 999);
  const sort = optionalNumber("sort_order", "Thứ tự", (n) => Number.isInteger(n) && Math.abs(n) <= 9999);
  const image_url = image("image_url", "Ảnh");
  const logo_url = image("logo_url", "Logo");
  const { industry, english, housing, status } = raw;
  if (
    !isOneOf(EB3_INDUSTRIES, industry) ||
    !isOneOf(EB3_JOB_ENGLISH, english) ||
    !isOneOf(EB3_JOB_HOUSING, housing) ||
    !isOneOf(EB3_JOB_STATUSES, status)
  ) {
    return { ok: false, errors: [...errors, "Ngành, tiếng Anh, chỗ ở hoặc trạng thái không hợp lệ."] };
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title_vi, title_en, employer_name, city: city || null, state, industry,
      wage_hourly: wage === null ? null : Math.round(wage * 100) / 100,
      english, housing, openings, status, image_url, logo_url,
      sort_order: sort ?? 0,
      published: raw.published === true,
    },
  };
}
